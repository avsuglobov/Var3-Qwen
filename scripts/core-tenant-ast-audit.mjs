#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { execFileSync } from "node:child_process";
import { builtinModules } from "node:module";
import { createRequire } from "node:module";
const require = createRequire(path.join(process.cwd(), "package.json"));
const ts = require("typescript");

const root = process.cwd();
const configPath = ts.findConfigFile(root, ts.sys.fileExists, "tsconfig.json");
if (!configPath) throw new Error("tsconfig.json not found");
const configFile = ts.readConfigFile(configPath, ts.sys.readFile);
if (configFile.error) throw new Error(ts.flattenDiagnosticMessageText(configFile.error.messageText, "\n"));
const parsed = ts.parseJsonConfigFileContent(configFile.config, ts.sys, path.dirname(configPath), { noEmit: true }, configPath);
const configDiagnostics = parsed.errors;
if (configDiagnostics.length) {
  for (const d of configDiagnostics) console.error(ts.flattenDiagnosticMessageText(d.messageText, "\n"));
  process.exit(2);
}
const program = ts.createProgram({ rootNames: parsed.fileNames, options: parsed.options, projectReferences: parsed.projectReferences });
const checker = program.getTypeChecker();
const sourceFiles = program.getSourceFiles().filter(sf => !sf.isDeclarationFile && !sf.fileName.includes("/node_modules/"));
const rel = f => path.relative(root, f).split(path.sep).join("/");
const diagnostics = ts.getPreEmitDiagnostics(program).map(d => ({
  code:d.code, category:ts.DiagnosticCategory[d.category], file:d.file ? rel(d.file.fileName) : null,
  line:d.file && d.start !== undefined ? d.file.getLineAndCharacterOfPosition(d.start).line+1 : null,
  message:ts.flattenDiagnosticMessageText(d.messageText,"\n")
}));
const inventory = sourceFiles.map(sf => {
  let size=0; try { size=fs.statSync(sf.fileName).size; } catch {}
  let gitBlobSha=null; try { gitBlobSha=execFileSync("git",["hash-object",sf.fileName],{encoding:"utf8"}).trim(); } catch {}
  return {path:rel(sf.fileName), language:sf.scriptKind, sizeBytes:size, gitBlobSha};
}).sort((a,b)=>a.path.localeCompare(b.path));
const imports=[], calls=[], storeSites=[], unresolved=[];
const symbolKey = sym => {
  const s = sym && (sym.flags & ts.SymbolFlags.Alias) ? checker.getAliasedSymbol(sym) : sym;
  if (!s) return null;
  const d=s.valueDeclaration || s.declarations?.[0];
  return {name:s.getName(), declaration:d ? rel(d.getSourceFile().fileName)+":"+ (d.getSourceFile().getLineAndCharacterOfPosition(d.getStart()).line+1) : null};
};
function enclosingFunction(n) {
  for(let p=n.parent;p;p=p.parent) if(ts.isFunctionLike(p)) return p;
  return undefined;
}
function isStoreRoot(expr) {
  let base=expr;
  while(ts.isPropertyAccessExpression(base)||ts.isElementAccessExpression(base)) base=base.expression;
  const isFactoryCall=node=>{
    if(!ts.isCallExpression(node)) return false;
    const sym=checker.getSymbolAtLocation(node.expression);
    const t=symbolKey(sym);
    return t?.name==="getServerStore" || (t?.declaration||"").includes("/lib/server/store.ts");
  };
  if(isFactoryCall(base)) return true;
  if(ts.isIdentifier(base)) {
    const sym=checker.getSymbolAtLocation(base);
    for(const d of sym?.declarations||[]) if(ts.isVariableDeclaration(d)&&d.initializer&&isFactoryCall(d.initializer)) return true;
  }
  return false;
}
function functionName(n) {
  const f=enclosingFunction(n); if(!f) return "<module>";
  if(f.name && ts.isIdentifier(f.name)) return f.name.text;
  const p=f.parent;
  if(ts.isVariableDeclaration(p) && ts.isIdentifier(p.name)) return p.name.text;
  if(ts.isPropertyAssignment(p) && (ts.isIdentifier(p.name)||ts.isStringLiteral(p.name))) return p.name.text;
  return "<anonymous>";
}
for (const sf of sourceFiles) {
  const from=rel(sf.fileName);
  const visit=n=>{
    if(ts.isImportDeclaration(n)||ts.isExportDeclaration(n)) {
      const spec=n.moduleSpecifier;
      if(spec && ts.isStringLiteral(spec)) {
        const resolved=ts.resolveModuleName(spec.text,sf.fileName,parsed.options,ts.sys).resolvedModule;
        const builtin=spec.text.startsWith("node:") || builtinModules.includes(spec.text);
        const asset=/\\.(css|scss|sass|less|svg|png|jpe?g|webp|woff2?)$/i.test(spec.text);
        imports.push({from,specifier:spec.text,to:resolved?rel(resolved.resolvedFileName):null,unresolved:!resolved&&!builtin&&!asset,resolutionKind:resolved?"resolved":builtin?"node-builtin":asset?"asset":"unresolved"});
      }
    }
    if(ts.isCallExpression(n)||ts.isNewExpression(n)) {
      const expr=n.expression;
      const sym=checker.getSymbolAtLocation(expr) || (ts.isPropertyAccessExpression(expr)?checker.getSymbolAtLocation(expr.name):undefined);
      const target=symbolKey(sym);
      const caller={file:from,name:functionName(n),line:sf.getLineAndCharacterOfPosition(n.getStart()).line+1};
      const edge={caller,target,expression:expr.getText(sf).slice(0,240),kind:ts.isNewExpression(n)?"new":"call"};
      calls.push(edge);
      if(!target) unresolved.push({...edge,reason:"symbol-not-resolved"});
      const text=expr.getText(sf);
      const storeRoot=isStoreRoot(expr);
      const directFactory=target?.name==="getServerStore" && (target?.declaration||"").includes("/lib/server/store.ts");
      if(directFactory || (storeRoot && /\\.api(?:\\.|$)|\\.driver(?:Search)?(?:\\.|$)/.test(text)) || (target?.declaration||"").includes("/server/store.ts")) {
        storeSites.push({...edge,classification:directFactory?"store-factory":(/\\.driver(?:Search)?/.test(text)?"store-driver-access":"store-api-access"),storeRoot,arguments:n.arguments?.map(a=>a.getText(sf).slice(0,160))||[]});
      }
    }
    if(ts.isImportEqualsDeclaration(n)) imports.push({from,specifier:n.moduleReference.getText(sf),to:null,unresolved:true,kind:"import-equals"});
    ts.forEachChild(n,visit);
  };
  visit(sf);
}
const outputDir=path.join(root,"artifacts","core-ast"); fs.mkdirSync(outputDir,{recursive:true});
const write=(name,data)=>fs.writeFileSync(path.join(outputDir,name),JSON.stringify(data,null,2)+"\n");
write("source-inventory.json",{count:inventory.length,files:inventory});
write("compiler-diagnostics.json",{count:diagnostics.length,diagnostics});
write("import-graph.json",{count:imports.length,unresolved:imports.filter(x=>x.unresolved).length,edges:imports});
write("call-graph.json",{count:calls.length,unresolved:unresolved.length,edges:calls,unresolvedEdges:unresolved});
write("store-callsites.json",{count:storeSites.length,callsites:storeSites});
const summary={typescript:ts.version,tsconfig:rel(configPath),sourceFiles:inventory.length,diagnostics:diagnostics.length,imports:imports.length,unresolvedImports:imports.filter(x=>x.unresolved).length,calls:calls.length,unresolvedCalls:unresolved.length,storeCallsiteCandidates:storeSites.length};
write("summary.json",summary);
console.log(JSON.stringify(summary,null,2));
if(diagnostics.length) process.exitCode=1;
