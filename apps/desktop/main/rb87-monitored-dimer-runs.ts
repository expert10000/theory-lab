import { createHash } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, rmdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isMonitoredDimerRequest, type MonitoredDimerRequest, type MonitoredDimerResult,
  type MonitoredDimerSummary } from "../../../packages/contracts/rb87-monitored-dimer";
import { MONITORED_DIMER_CSV_SHA256, MONITORED_DIMER_PDF_SHA256,
  consistentMonitoredDimer,parseMonitoredDimerArchive } from "../../../packages/models/rb87-monitored-dimer";

const identifier=/^[A-Za-z0-9_-]{1,100}$/;
const digest=(bytes:string|Buffer)=>createHash("sha256").update(bytes).digest("hex");

/** Pinned Chapter VIII source and independent replay gate every saved result. */
export class MonitoredDimerRunStore {
  constructor(private readonly root:string,private readonly sourceRoot:string){}
  async source(){
    const [pdf,csv]=await Promise.all([
      readFile(join(this.sourceRoot,"Chapter_8_Measurement_Feedback_QEC.pdf")),
      readFile(join(this.sourceRoot,"trajectory_results.csv"))]);
    const pdfSha256=digest(pdf),csvSha256=digest(csv);
    if(pdfSha256!==MONITORED_DIMER_PDF_SHA256||csvSha256!==MONITORED_DIMER_CSV_SHA256)
      throw new Error("Pinned Chapter VIII source changed");
    return {source:{pdfSha256,csvSha256},archive:parseMonitoredDimerArchive(csv.toString("utf8"))};
  }
  private summary(result:MonitoredDimerResult,resultSha256:string):MonitoredDimerSummary{
    return {runId:result.runId,resultSha256,source:result.source,
      seed:result.seed,trajectoriesPerStrength:result.trajectoriesPerStrength,
      computedAt:result.computedAt};
  }
  async record(request:MonitoredDimerRequest,result:MonitoredDimerResult){
    if(!isMonitoredDimerRequest(request)||!identifier.test(result.runId))
      throw new Error("Invalid monitored dimer request or run ID");
    const pinned=await this.source();
    if(!consistentMonitoredDimer(result,request,pinned.source,pinned.archive))
      throw new Error("Invalid monitored dimer result");
    await mkdir(this.root,{recursive:true});
    const target=join(this.root,result.runId),claim=join(this.root,`.claim-${result.runId}`);
    await mkdir(claim);
    try{
      const stage=await mkdtemp(join(this.root,".stage-"));
      try{
        const requestText=JSON.stringify(request,null,2)+"\n",resultText=JSON.stringify(result,null,2)+"\n";
        const manifest={schema:"quantum-rb87-monitored-dimer-run/v1",runId:result.runId,
          requestSha256:digest(requestText),resultSha256:digest(resultText)};
        await writeFile(join(stage,"request.json"),requestText,{flag:"wx"});
        await writeFile(join(stage,"result.json"),resultText,{flag:"wx"});
        await writeFile(join(stage,"manifest.json"),JSON.stringify(manifest,null,2)+"\n",{flag:"wx"});
        try{await lstat(target);throw new Error("Monitored dimer run already exists");}
        catch(error){if((error as NodeJS.ErrnoException).code!=="ENOENT")throw error;}
        await this.source();await rename(stage,target);
        return this.summary(result,manifest.resultSha256);
      }catch(error){await rm(stage,{recursive:true,force:true});throw error;}
    }finally{await rmdir(claim);}
  }
  private async load(runId:string){
    if(!identifier.test(runId))throw new Error("Invalid monitored dimer run ID");
    const directory=join(this.root,runId),info=await lstat(directory);
    if(!info.isDirectory()||info.isSymbolicLink())throw new Error("Invalid monitored dimer run directory");
    for(const name of ["manifest.json","request.json","result.json"]){
      const item=await lstat(join(directory,name));
      if(!item.isFile()||item.isSymbolicLink()||item.size>(name==="result.json"?32*1024*1024:16*1024))
        throw new Error("Invalid monitored dimer run file");
    }
    const [manifestText,requestText,resultText]=await Promise.all([
      readFile(join(directory,"manifest.json"),"utf8"),readFile(join(directory,"request.json"),"utf8"),
      readFile(join(directory,"result.json"),"utf8")]);
    const manifest=JSON.parse(manifestText);
    if(manifest.schema!=="quantum-rb87-monitored-dimer-run/v1"||manifest.runId!==runId||
       !/^[a-f0-9]{64}$/.test(manifest.requestSha256)||!/^[a-f0-9]{64}$/.test(manifest.resultSha256)||
       manifest.requestSha256!==digest(requestText)||manifest.resultSha256!==digest(resultText))
      throw new Error("Monitored dimer run failed integrity check");
    const request:unknown=JSON.parse(requestText),result=JSON.parse(resultText) as MonitoredDimerResult;
    if(!isMonitoredDimerRequest(request)||result.runId!==runId)
      throw new Error("Monitored dimer request changed");
    const pinned=await this.source();
    if(!consistentMonitoredDimer(result,request,pinned.source,pinned.archive))
      throw new Error("Monitored dimer run failed scientific replay check");
    return {result,resultSha256:manifest.resultSha256};
  }
  async get(runId:string){return(await this.load(runId)).result;}
  async list():Promise<MonitoredDimerSummary[]>{
    await mkdir(this.root,{recursive:true});
    const entries=await readdir(this.root,{withFileTypes:true}),rows:MonitoredDimerSummary[]=[];
    for(const entry of entries){
      if(!entry.isDirectory()||!identifier.test(entry.name))continue;
      try{const {result,resultSha256}=await this.load(entry.name);rows.push(this.summary(result,resultSha256));}
      catch{/* Changed source or forged run is withheld. */}
    }
    return rows.sort((a,b)=>b.computedAt.localeCompare(a.computedAt));
  }
}
