import { createHash } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, rmdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isBoseChainBackactionRequest, type BoseChainBackactionRequest,
  type BoseChainBackactionResult, type BoseChainBackactionSummary } from "../../../packages/contracts/bose-chain-backaction";
import { consistentBoseChainBackaction } from "../../../packages/models/bose-chain-backaction";
import { BoseChainQuenchRunStore } from "./bose-chain-quench-runs";
import { BoseChainEntanglementRunStore } from "./bose-chain-entanglement-runs";

const identifier=/^[A-Za-z0-9_-]{1,100}$/;
const digest=(text:string)=>createHash("sha256").update(text).digest("hex");

/** Immutable ideal measurement branches with both quench and entropy ancestry. */
export class BoseChainBackactionRunStore {
  constructor(private readonly root:string,private readonly quenches:BoseChainQuenchRunStore,
    private readonly entanglements:BoseChainEntanglementRunStore){}
  private async parents(request:BoseChainBackactionRequest){
    const [quench,entanglement]=await Promise.all([
      this.quenches.verified(request.sourceRunId),
      this.entanglements.verified(request.entanglementRunId)]);
    if(quench.resultSha256!==request.sourceResultSha256||
       entanglement.resultSha256!==request.entanglementResultSha256||
       entanglement.result.source.sourceRunId!==quench.result.runId||
       entanglement.result.source.sourceResultSha256!==quench.resultSha256)
      throw new Error("Backaction quench or entanglement parent changed");
    return {quench,entanglement};
  }
  private summary(result:BoseChainBackactionResult,resultSha256:string):BoseChainBackactionSummary{
    return {runId:result.runId,resultSha256,sourceRunId:result.source.sourceRunId,
      sourceResultSha256:result.source.sourceResultSha256,
      entanglementRunId:result.source.entanglementRunId,
      entanglementResultSha256:result.source.entanglementResultSha256,
      sampleIndex:result.source.sampleIndex,siteIndex:result.source.siteIndex,
      computedAt:result.computedAt};
  }
  async record(request:BoseChainBackactionRequest,result:BoseChainBackactionResult){
    if(!isBoseChainBackactionRequest(request)||!identifier.test(result.runId))
      throw new Error("Invalid backaction request or run ID");
    const {quench,entanglement}=await this.parents(request);
    if(!consistentBoseChainBackaction(quench.result,quench.resultSha256,
      entanglement.result,entanglement.resultSha256,request,result))
      throw new Error("Invalid or inconsistent backaction evidence");
    await mkdir(this.root,{recursive:true});
    const target=join(this.root,result.runId),claim=join(this.root,`.claim-${result.runId}`);
    await mkdir(claim);
    try{
      const stage=await mkdtemp(join(this.root,".stage-"));
      try{
        const requestText=JSON.stringify(request,null,2)+"\n",resultText=JSON.stringify(result,null,2)+"\n";
        const manifest={schema:"quantum-bose-chain-backaction-run/v1",runId:result.runId,
          requestSha256:digest(requestText),resultSha256:digest(resultText)};
        await writeFile(join(stage,"request.json"),requestText,{flag:"wx"});
        await writeFile(join(stage,"result.json"),resultText,{flag:"wx"});
        await writeFile(join(stage,"manifest.json"),JSON.stringify(manifest,null,2)+"\n",{flag:"wx"});
        try{await lstat(target);throw new Error("Backaction run already exists");}
        catch(error){if((error as NodeJS.ErrnoException).code!=="ENOENT")throw error;}
        await this.parents(request);
        await rename(stage,target);
        return this.summary(result,manifest.resultSha256);
      }catch(error){await rm(stage,{recursive:true,force:true});throw error;}
    }finally{await rmdir(claim);}
  }
  private async load(runId:string){
    if(!identifier.test(runId))throw new Error("Invalid backaction run ID");
    const directory=join(this.root,runId),info=await lstat(directory);
    if(!info.isDirectory()||info.isSymbolicLink())throw new Error("Invalid backaction run directory");
    for(const name of ["manifest.json","request.json","result.json"]){
      const item=await lstat(join(directory,name));
      if(!item.isFile()||item.isSymbolicLink()||item.size>2*1024*1024)
        throw new Error("Invalid backaction run file");
    }
    const [manifestText,requestText,resultText]=await Promise.all([
      readFile(join(directory,"manifest.json"),"utf8"),readFile(join(directory,"request.json"),"utf8"),
      readFile(join(directory,"result.json"),"utf8")]);
    const manifest=JSON.parse(manifestText);
    if(manifest.schema!=="quantum-bose-chain-backaction-run/v1"||manifest.runId!==runId||
       !/^[a-f0-9]{64}$/.test(manifest.requestSha256)||!/^[a-f0-9]{64}$/.test(manifest.resultSha256)||
       manifest.requestSha256!==digest(requestText)||manifest.resultSha256!==digest(resultText))
      throw new Error("Backaction run failed integrity check");
    const request:unknown=JSON.parse(requestText),result=JSON.parse(resultText) as BoseChainBackactionResult;
    if(!isBoseChainBackactionRequest(request)||result.runId!==runId)
      throw new Error("Backaction request changed");
    const {quench,entanglement}=await this.parents(request);
    if(!consistentBoseChainBackaction(quench.result,quench.resultSha256,
      entanglement.result,entanglement.resultSha256,request,result))
      throw new Error("Backaction run failed scientific replay check");
    return {result,resultSha256:manifest.resultSha256};
  }
  async get(runId:string){return(await this.load(runId)).result;}
  async verified(runId:string){return this.load(runId);}
  async list():Promise<BoseChainBackactionSummary[]>{
    await mkdir(this.root,{recursive:true});
    const entries=await readdir(this.root,{withFileTypes:true}),rows:BoseChainBackactionSummary[]=[];
    for(const entry of entries){
      if(!entry.isDirectory()||!identifier.test(entry.name))continue;
      try{const {result,resultSha256}=await this.load(entry.name);rows.push(this.summary(result,resultSha256));}
      catch{/* Changed ancestor or forged branches are withheld. */}
    }
    return rows.sort((a,b)=>b.computedAt.localeCompare(a.computedAt));
  }
}
