#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const ts = require("typescript");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.resolve(root, "artifacts", "tenant-ast");
fs.mkdirSync(outDir, { recursive: true });
const configPath = ts.findConfigFile(root, ts.sys.fileExists, "tsconfig.json");
if (!configPath) throw new Error("tsconfig.json not found");
const configRead = ts.readConfigFile(configPath, ts.sys.readFile);
if (configRead.error) throw new Error(ts.flattenDiagnosticMessageText(configRead.error.messageText, "\n"));
const parsed = ts.parseJsonConfigFileContent(configRead.config, ts.sys, root, { noEmit: true }, configPath);
if (parsed.errors.length) throw new Error("TypeScript project configuration has errors: " + parsed.errors.map(d => ts.flattenDiagnosticMessageText(d.messageText, "\n")).join("; "));
if (!parsed.fileNames.length) throw new Error("tsconfig resolved zero source files");
const program = ts.createProgram({ rootNames: parsed.fileNames, options: parsed.options, projectReferences: parsed.projectReferences });
const checker = program.getTypeChecker();
const sourceFiles = program.getSourceFiles().filter(sf => !sf.isDeclarationFile && !sf.fileName.includes(path.sep + "node_modules" + path.sep));
if (!sourceFiles.length) throw new Error("TypeScript Program contains zero project source files");
const rel = file => path.relative(root, file).replaceAll(path.sep, "/");
const diag = d => { const p = d.file && d.start !== undefined ? d.file.getLineAndCharacterOfPosition(d.start) : null; return {code:d.code,category:ts.DiagnosticCategory[d.category],file:d.file?rel(d.file.fileName):null,line:p?p.line+1:null,column:p?p.character+1:null,message:ts.flattenDiagnosticMessageText(d.messageText,"\n")}; };
function symbolOf(node) { let s=checker.getSymbolAtLocation(node); if(s && (s.flags & ts.SymbolFlags.Alias)){try{s=checker.getAliasedSymbol(s)}catch{}} return s; }
function symbolKey(s) { if(!s)return null; const d=s.getDeclarations?.()[0]; return d?rel(d.getSourceFile().fileName)+":"+d.pos+":"+s.getName():"external:"+s.getName(); }
const fnKinds = new Set([ts.SyntaxKind.FunctionDeclaration,ts.SyntaxKind.MethodDeclaration,ts.SyntaxKind.FunctionExpression,ts.SyntaxKind.ArrowFunction,ts.SyntaxKind.GetAccessor,ts.SyntaxKind.SetAccessor,ts.SyntaxKind.Constructor]);
const isFn = n => fnKinds.has(n.kind);
const nameOf = n => n.name && ts.isIdentifier(n.name)?n.name.text:(ts.isVariableDeclaration(n)&&ts.isIdentifier(n.name)?n.name.text:ts.SyntaxKind[n.kind]);
const decls = new Map(), imports=[], calls=[], unresolved=[], routes=[], sinks=[], ctxTouches=[], rawTouches=[];
for (const sf of sourceFiles) {
  const walkDecl=n=>{ if(isFn(n)){let s=n.name?symbolOf(n.name):null;if(!s&&n.parent&&ts.isVariableDeclaration(n.parent))s=symbolOf(n.parent.name);const key=symbolKey(s)||rel(sf.fileName)+":"+n.pos+":"+nameOf(n);decls.set(key,{key,file:rel(sf.fileName),name:nameOf(n),line:sf.getLineAndCharacterOfPosition(n.getStart(sf)).line+1,node:n});} ts.forEachChild(n,walkDecl); };
  walkDecl(sf);
}
const declByNode=new Map([...decls.values()].map(d=>[d.node,d]));
for (const sf of sourceFiles) {
 const walk=n=>{
  if(ts.isImportDeclaration(n)||ts.isExportDeclaration(n)){const m=n.moduleSpecifier;if(m&&ts.isStringLiteral(m)){const s=symbolOf(m),ds=s?.getDeclarations?.()||[],target=ds.find(d=>ts.isSourceFile(d))?.fileName||null;imports.push({from:rel(sf.fileName),specifier:m.text,to:target?rel(target):null,resolved:!!target,kind:ts.isImportDeclaration(n)?"import":"export"});}}
  if(ts.isCallExpression(n)||ts.isNewExpression(n)){
   const expr=n.expression, s=symbolOf(ts.isPropertyAccessExpression(expr)?expr.name:expr), target=(s?.getDeclarations?.()||[]).find(d=>isFn(d)), caller=(()=>{for(let p=n.parent;p;p=p.parent)if(isFn(p))return p;return null})(), from=caller?(declByNode.get(caller)?.key||rel(sf.fileName)+":"+caller.pos):rel(sf.fileName)+":<module>", name=s?.getName?.()||expr.getText(sf), line=sf.getLineAndCharacterOfPosition(n.getStart(sf)).line+1;
   const edge={from,to:target?symbolKey(s):null,fromFile:rel(sf.fileName),toFile:target?rel(target.getSourceFile().fileName):null,symbol:name,line,resolved:!!target};
   calls.push(edge); if(!target)unresolved.push({...edge,expression:expr.getText(sf).slice(0,180)});
   if(/store|repository|driver|query|execute|transaction/i.test(name)||/\/store\./i.test(edge.toFile||""))sinks.push(edge);
   if(/getServerStore|currentWorkspaceId|workspaceContext|enterWorkspaceContext|updateWorkspaceContext|runWithWorkspace|runWithoutWorkspace|guardApi|guardTenantApi|withV1|guardV1/.test(name))ctxTouches.push(edge);
   if(/\.driver\b|driver\.query|\.query\(/.test(expr.getText(sf)))rawTouches.push({...edge,expression:expr.getText(sf).slice(0,180)});
  }
  ts.forEachChild(n,walk);
 };
 walk(sf);
 if(/\/app\/api\/.*\/route\.[cm]?[jt]sx?$/.test(rel(sf.fileName))){
  const handlers=[];for(const st of sf.statements){if(ts.isFunctionDeclaration(st)&&st.name&&st.modifiers?.some(m=>m.kind===ts.SyntaxKind.ExportKeyword))handlers.push(st.name.text);if(ts.isVariableStatement(st)&&st.modifiers?.some(m=>m.kind===ts.SyntaxKind.ExportKeyword))for(const d of st.declarationList.declarations)if(ts.isIdentifier(d.name))handlers.push(d.name.text);}
  routes.push({file:rel(sf.fileName),handlers:handlers.filter(x=>["GET","POST","PUT","PATCH","DELETE","HEAD","OPTIONS"].includes(x))});
 }
}
const diagnostics=ts.getPreEmitDiagnostics(program).map(diag);
const inventory=sourceFiles.map(sf=>({path:rel(sf.fileName),language:sf.fileName.endsWith(".tsx")?"tsx":sf.fileName.endsWith(".ts")?"ts":sf.fileName.endsWith(".jsx")?"jsx":"js",bytes:Buffer.byteLength(sf.text),statements:sf.statements.length}));
const unresolvedImports=imports.filter(e=>!e.resolved&&!e.specifier.startsWith("node:")&&!e.specifier.startsWith(".")&&!e.specifier.startsWith("@/"));
const summary={typescriptVersion:ts.version,config:rel(configPath),rootFileCount:parsed.fileNames.length,programSourceFileCount:sourceFiles.length,functionDeclarationCount:decls.size,importExportEdgeCount:imports.length,unresolvedImportCount:unresolvedImports.length,callEdgeCount:calls.length,unresolvedCallCount:unresolved.length,apiRouteFileCount:routes.length,apiHandlerCount:routes.reduce((n,r)=>n+r.handlers.length,0),storeSinkCandidateCount:sinks.length,tenantContextTouchCount:ctxTouches.length,rawDriverTouchCount:rawTouches.length,compilerDiagnosticCount:diagnostics.length,errorDiagnosticCount:diagnostics.filter(d=>d.category==="Error").length};
const outputs={"summary":summary,"source-inventory":inventory,"import-export-graph":imports,"call-graph":calls,"unresolved-calls":unresolved,"api-route-entrypoints":routes,"store-sink-candidates":sinks,"tenant-context-touches":ctxTouches,"raw-driver-touches":rawTouches,"compiler-diagnostics":diagnostics};
for(const [name,data] of Object.entries(outputs))fs.writeFileSync(path.join(outDir,name+".json"),JSON.stringify(data,null,2)+"\n");
console.log(JSON.stringify(summary,null,2));
if(diagnostics.some(d=>d.category==="Error"))process.exitCode=1;
if(unresolvedImports.length){console.error("Unresolved non-relative import declarations: "+unresolvedImports.length);process.exitCode=1;}
