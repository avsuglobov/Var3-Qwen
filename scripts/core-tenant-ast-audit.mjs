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
const imports=[], calls=[], storeSites=[], storeFactories=[], unresolved=[], routeRoots=[];
const symbolKey = sym => {
  const s = sym && (sym.flags & ts.SymbolFlags.Alias) ? checker.getAliasedSymbol(sym) : sym;
  if (!s) return null;
  let d=s.valueDeclaration || s.declarations?.[0];
  if (d && (ts.isVariableDeclaration(d) || ts.isPropertyAssignment(d)) && d.initializer && ts.isFunctionLike(d.initializer)) d=d.initializer;
  const id=d ? rel(d.getSourceFile().fileName)+":"+ (d.getSourceFile().getLineAndCharacterOfPosition(d.getStart()).line+1) : null;
  return {name:s.getName(), declaration:id, id};
}
function functionNodeId(fn,sf) {
  return rel(sf.fileName)+":"+ (sf.getLineAndCharacterOfPosition(fn.getStart()).line+1);
};
function enclosingFunction(n) {
  for(let p=n.parent;p;p=p.parent) if(ts.isFunctionLike(p)) return p;
  return undefined;
}
function isStoreRoot(expr) {
  let base=expr;
  while(ts.isPropertyAccessExpression(base)||ts.isElementAccessExpression(base)) base=base.expression;
  if(!ts.isIdentifier(base) && !ts.isCallExpression(base)) return false;
  const type=checker.getTypeAtLocation(base);
  const typeSymbol=type.aliasSymbol || type.getSymbol();
  const typeName=checker.typeToString(type);
  return typeSymbol?.getName()==="ServerStore" ||
    typeName==="ServerStore" ||
    typeName.endsWith(".ServerStore") ||
    (typeSymbol?.declarations||[]).some(d=>rel(d.getSourceFile().fileName)==="lib/server/store.ts");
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
    if(from.startsWith("app/api/") && /\/route\.[cm]?[jt]sx?$/.test(from)) {
      const methods=new Set(["GET","POST","PUT","PATCH","DELETE","HEAD","OPTIONS"]);
      if(ts.isFunctionDeclaration(n) && n.name && methods.has(n.name.text) && n.modifiers?.some(m=>m.kind===ts.SyntaxKind.ExportKeyword)) {
        routeRoots.push({id:functionNodeId(n,sf),file:from,method:n.name.text,kind:"direct-handler"});
      }
      if(ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && methods.has(n.name.text) && n.initializer) {
        if(ts.isFunctionLike(n.initializer)) routeRoots.push({id:functionNodeId(n.initializer,sf),file:from,method:n.name.text,kind:"direct-handler"});
        else if(ts.isCallExpression(n.initializer)) {
          for(const arg of n.initializer.arguments) if(ts.isFunctionLike(arg)) routeRoots.push({id:functionNodeId(arg,sf),file:from,method:n.name.text,kind:"higher-order-callback"});
        }
      }
    }
    if(ts.isImportDeclaration(n)||ts.isExportDeclaration(n)) {
      const spec=n.moduleSpecifier;
      if(spec && ts.isStringLiteral(spec)) {
        const resolved=ts.resolveModuleName(spec.text,sf.fileName,parsed.options,ts.sys).resolvedModule;
        const builtin=spec.text.startsWith("node:") || builtinModules.includes(spec.text);
        const asset=/\.(css|scss|sass|less|svg|png|jpe?g|webp|woff2?)$/i.test(spec.text);
        imports.push({from,specifier:spec.text,to:resolved?rel(resolved.resolvedFileName):null,unresolved:!resolved&&!builtin&&!asset,resolutionKind:resolved?"resolved":builtin?"node-builtin":asset?"asset":"unresolved"});
      }
    }
    if(ts.isCallExpression(n)||ts.isNewExpression(n)) {
      const expr=n.expression;
      const sym=checker.getSymbolAtLocation(expr) || (ts.isPropertyAccessExpression(expr)?checker.getSymbolAtLocation(expr.name):undefined);
      const target=symbolKey(sym);
      const enclosing=enclosingFunction(n);
      const callerId=enclosing?functionNodeId(enclosing,sf):from+":<module>";
      const caller={file:from,name:functionName(n),line:sf.getLineAndCharacterOfPosition(n.getStart()).line+1};
      const edge={caller,callerId,target,targetId:target?.id||null,expression:expr.getText(sf).slice(0,240),kind:ts.isNewExpression(n)?"new":"call"};
      calls.push(edge);
      if(!target) unresolved.push({...edge,reason:"symbol-not-resolved"});
      const text=expr.getText(sf);
      const storeRoot=isStoreRoot(expr);
      const directFactory=target?.name==="getServerStore" && (target?.declaration||"").includes("lib/server/store.ts");
      if(directFactory) {
        storeFactories.push({...edge,arguments:n.arguments?.map(a=>a.getText(sf).slice(0,160))||[]});
      }
      const hasStoreDataAccess=text.includes(".api.") || text.includes(".driver") || text.includes(".driverSearch");
      if(storeRoot && hasStoreDataAccess) {
        storeSites.push({...edge,classification:text.includes(".driver")?"store-driver-access":"store-api-access",storeRoot,arguments:n.arguments?.map(a=>a.getText(sf).slice(0,160))||[]});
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
write("store-factories.json",{count:storeFactories.length,factories:storeFactories});
const adjacency=new Map();
for(const edge of calls) if(edge.targetId) {
  if(!adjacency.has(edge.callerId)) adjacency.set(edge.callerId,[]);
  adjacency.get(edge.callerId).push(edge.targetId);
}
const routeReachability=routeRoots.map(route=>{
  const seen=new Set([route.id]), queue=[route.id];
  while(queue.length) {
    const current=queue.shift();
    for(const next of adjacency.get(current)||[]) if(!seen.has(next)) { seen.add(next); queue.push(next); }
  }
  const reachedStore=storeSites.filter(site=>seen.has(site.callerId));
  const unknown=unresolved.filter(edge=>seen.has(edge.callerId));
  return {route,reachableFunctionNodes:seen.size,storeCallsites:reachedStore,unresolvedCallsFromReachableFunctions:unknown};
});
write("route-store-reachability.json",{routeCount:routeRoots.length,routes:routeReachability});
const summary={sourceCommit:process.env.CORE_SOURCE_SHA||null,typescript:ts.version,tsconfig:rel(configPath),sourceFiles:inventory.length,diagnostics:diagnostics.length,imports:imports.length,unresolvedImports:imports.filter(x=>x.unresolved).length,calls:calls.length,unresolvedCalls:unresolved.length,storeDataCallsites:storeSites.length,storeFactoryCalls:storeFactories.length,routeRoots:routeRoots.length,routesReachingStore:routeReachability.filter(x=>x.storeCallsites.length>0).length};
write("summary.json",summary);
console.log(JSON.stringify(summary,null,2));
if(diagnostics.length) process.exitCode=1;
