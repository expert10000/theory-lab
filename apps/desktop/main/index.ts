import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  shell,
  session,
  type IpcMainInvokeEvent,
} from "electron";
import { join, isAbsolute } from "node:path";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { randomUUID, createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { chooseMath3DTarget, launchMath3D, launchMath3DStudy } from "./math3d-launch";
import { CHAPTER51_SOURCE_URL } from "../../../packages/models/chapter51-coupled-well";
import { prepareHofstadterStudyHandoff, prepareQwzStudyHandoff, verifyQwzStudyHandoff } from "./math3d-study-handoff";
import { resolveSourceRunLaunch, sourceRunLaunchArguments } from "./source-run-launch";
import { WorkerSupervisor } from "./worker";
import { EvolutionCoordinator } from "./evolution";
import { RunStore } from "./runs";
import { integrationBusRoot, startLocalIntegrationBus } from "./local-integration-bus";
import { SharedArtifactStore } from "./shared-artifact-store";
import { QwzPhaseDiagramStore } from "./qwz-phase-diagrams";
import { SpectrumStudyStore } from "./spectrum-studies";
import { IsingStudyStore } from "./ising-studies";
import {HofstadterFluxStudyStore} from "./hofstadter-flux-studies";
import {HofstadterEdgeStudyStore} from "./hofstadter-edge-studies";
import {RiceMeleConvergenceStudyStore} from "./rice-mele-convergence-studies";
import { IsingStateStore } from "./ising-state";
import {IsingQuenchStore} from "./ising-quench";
import { QecRepetitionRunStore } from "./qec-repetition-runs";
import { BoseHubbardRunStore } from "./bose-hubbard-runs";
import { BoseChainRunStore } from "./bose-chain-runs";
import { SpatialDoubleWellRunStore } from "./spatial-double-well-runs";
import { assertSpatialDoubleWellJob } from "../../../packages/contracts/spatial-double-well";
import { SpatialWellBarrierRunStore } from "./spatial-well-barrier-runs";
import { assertSpatialWellBarrierJob } from "../../../packages/contracts/spatial-well-barriers";
import { SpatialWellDynamicsRunStore } from "./spatial-well-dynamics-runs";
import { assertSpatialWellDynamicsRequest } from "../../../packages/contracts/spatial-well-dynamics";
import { SpatialWellSweepRunStore } from "./spatial-well-sweep-runs";
import { assertSpatialWellSweepRequest } from "../../../packages/contracts/spatial-well-sweep";
import { SpatialWellInterferenceRunStore } from "./spatial-well-interference-runs";
import { assertSpatialWellInterferenceRequest } from "../../../packages/contracts/spatial-well-interference";
import { SpatialWellInterferenceMapRunStore } from "./spatial-well-interference-map-runs";
import { assertSpatialWellInterferenceMapRequest } from "../../../packages/contracts/spatial-well-interference-map";
import { SpatialWellMultilevelRunStore } from "./spatial-well-multilevel-runs";
import { assertSpatialWellMultilevelRequest } from "../../../packages/contracts/spatial-well-multilevel";
import { SpatialWellMovingBasisRunStore } from "./spatial-well-moving-basis-runs";
import { assertSpatialWellMovingBasisRequest } from "../../../packages/contracts/spatial-well-moving-basis";
import { SpatialWellPathwaysRunStore } from "./spatial-well-pathways-runs";
import { assertSpatialWellPathwaysRequest } from "../../../packages/contracts/spatial-well-pathways";
import { SpatialWellValidityAtlasRunStore } from "./spatial-well-validity-atlas-runs";
import { assertSpatialWellValidityAtlasRequest } from "../../../packages/contracts/spatial-well-validity-atlas";
import { SpatialWellShapedCrossingsRunStore } from "./spatial-well-shaped-crossings-runs";
import { assertSpatialWellShapedCrossingsRequest } from "../../../packages/contracts/spatial-well-shaped-crossings";
import { SpatialWellPulseSearchRunStore } from "./spatial-well-pulse-search-runs";
import { assertSpatialWellPulseSearchRequest } from "../../../packages/contracts/spatial-well-pulse-search";
import { SpatialWellPulseRobustnessRunStore } from "./spatial-well-pulse-robustness-runs";
import { assertSpatialWellPulseRobustnessRequest } from "../../../packages/contracts/spatial-well-pulse-robustness";
import { SpatialWellReturnFidelityRunStore } from "./spatial-well-return-fidelity-runs";
import { assertSpatialWellReturnFidelityRequest } from "../../../packages/contracts/spatial-well-return-fidelity";
import { SpatialWellReturnPhaseRunStore } from "./spatial-well-return-phase-runs";
import { assertSpatialWellReturnPhaseRequest } from "../../../packages/contracts/spatial-well-return-phase";
import { SpatialWellAsymmetricReturnRunStore } from "./spatial-well-asymmetric-return-runs";
import { assertSpatialWellAsymmetricReturnRequest } from "../../../packages/contracts/spatial-well-asymmetric-return";
import { SpatialWellHoldDetuningRunStore } from "./spatial-well-hold-detuning-runs";
import { assertSpatialWellHoldDetuningRequest } from "../../../packages/contracts/spatial-well-hold-detuning";
import { SpatialWellControlAtlasRunStore } from "./spatial-well-control-atlas-runs";
import { assertSpatialWellControlAtlasRequest } from "../../../packages/contracts/spatial-well-control-atlas";
import { SpatialWellShortlistRobustnessRunStore } from "./spatial-well-shortlist-robustness-runs";
import { assertSpatialWellShortlistRobustnessRequest } from "../../../packages/contracts/spatial-well-shortlist-robustness";
import { SpatialWellTimingSensitivityRunStore } from "./spatial-well-timing-sensitivity-runs";
import { assertSpatialWellTimingSensitivityRequest } from "../../../packages/contracts/spatial-well-timing-sensitivity";
import { SpatialWellRobustSelectionRunStore } from "./spatial-well-robust-selection-runs";
import { assertSpatialWellRobustSelectionRequest } from "../../../packages/contracts/spatial-well-robust-selection";
import { SpatialWellFinalistFringesRunStore } from "./spatial-well-finalist-fringes-runs";
import { assertSpatialWellFinalistFringesRequest } from "../../../packages/contracts/spatial-well-finalist-fringes";
import { SpatialWellFringeFeaturesRunStore } from "./spatial-well-fringe-features-runs";
import { assertSpatialWellFringeFeaturesRequest } from "../../../packages/contracts/spatial-well-fringe-features";
import { SpatialWellTransientLevelsRunStore } from "./spatial-well-transient-levels-runs";
import { assertSpatialWellTransientLevelsRequest } from "../../../packages/contracts/spatial-well-transient-levels";
import { BoseChainQuenchRunStore } from "./bose-chain-quench-runs";
import { BoseChainMeasurementRunStore } from "./bose-chain-measurement-runs";
import { BoseChainOpenRunStore } from "./bose-chain-open-runs";
import { BoseChainTrajectoryRunStore } from "./bose-chain-trajectory-runs";
import { BoseChainObservationRunStore } from "./bose-chain-observation-runs";
import { BoseChainPhotonProxyRunStore } from "./bose-chain-photon-proxy-runs";
import { BoseChainImageRunStore } from "./bose-chain-image-runs";
import { BoseChainEntanglementRunStore } from "./bose-chain-entanglement-runs";
import { BoseChainBackactionRunStore } from "./bose-chain-backaction-runs";
import { MonitoredDimerRunStore } from "./rb87-monitored-dimer-runs";
import { PreparationRunStore } from "./rb87-preparation-runs";
import { LandauRunStore } from "./landau-runs";
import { BdGSectorRunStore } from "./bdg-sector-runs";
import { LatticePairingRunStore } from "./lattice-pairing-runs";
import { Ute2TopologyRunStore } from "./ute2-topology-runs";
import { Ute2EdgeRunStore } from "./ute2-edge-runs";
import { Ute2SceneProducer } from "./ute2-scenes";
import type { Ute2SceneKind } from "../../../packages/quantum-scene/ute2";
import { listCompanionChapters, verifiedCompanionPath } from "./companion";
import { assertBoseHubbardJob, isBoseHubbardResult } from "../../../packages/contracts/bose-hubbard";
import { consistentBoseHubbardResult } from "../../../packages/models/bose-hubbard";
import { assertBoseChainJob, isBoseChainResult } from "../../../packages/contracts/bose-chain";
import { consistentBoseChainResult } from "../../../packages/models/bose-chain";
import { isBoseChainQuenchRequest, isBoseChainQuenchResult } from "../../../packages/contracts/bose-chain-quench";
import { boseChainQuenchJob, consistentBoseChainQuenchResult } from "../../../packages/models/bose-chain-quench";
import { isBoseChainMeasurementRequest } from "../../../packages/contracts/bose-chain-measurement";
import { boseChainMeasurement } from "../../../packages/models/bose-chain-measurement";
import { boseChainOpenJob, isBoseChainOpenRequest, isBoseChainOpenResult } from "../../../packages/contracts/bose-chain-open";
import { isBoseChainTrajectoryRequest } from "../../../packages/contracts/bose-chain-trajectory";
import { boseChainTrajectories } from "../../../packages/models/bose-chain-trajectory";
import { isBoseChainObservationRequest } from "../../../packages/contracts/bose-chain-observation";
import { boseChainObservations } from "../../../packages/models/bose-chain-observation";
import { isBoseChainPhotonProxyRequest } from "../../../packages/contracts/bose-chain-photon-proxy";
import { boseChainPhotonProxy } from "../../../packages/models/bose-chain-photon-proxy";
import { isBoseChainImageRequest } from "../../../packages/contracts/bose-chain-image";
import { boseChainImage } from "../../../packages/models/bose-chain-image";
import { isBoseChainEntanglementRequest } from "../../../packages/contracts/bose-chain-entanglement";
import { boseChainEntanglement } from "../../../packages/models/bose-chain-entanglement";
import { isBoseChainBackactionRequest } from "../../../packages/contracts/bose-chain-backaction";
import { boseChainBackaction } from "../../../packages/models/bose-chain-backaction";
import { isMonitoredDimerRequest } from "../../../packages/contracts/rb87-monitored-dimer";
import { monitoredDimer } from "../../../packages/models/rb87-monitored-dimer";
import { isPreparationRequest } from "../../../packages/contracts/rb87-preparation";
import { preparation } from "../../../packages/models/rb87-preparation";
import { consistentBoseChainOpenResult } from "../../../packages/models/bose-chain-open";
import { assertLandauJob, isLandauResult } from "../../../packages/contracts/landau";
import { consistentLandauResult } from "../../../packages/models/landau";
import { assertBdGSectorJob, isBdGSectorResult } from "../../../packages/contracts/bdg-sector";
import { consistentBdGSectorResult } from "../../../packages/models/bdg-sector";
import { assertLatticePairingJob, isLatticePairingResult } from "../../../packages/contracts/lattice-pairing";
import { consistentLatticePairingResult } from "../../../packages/models/lattice-pairing";
import { assertUte2TopologyJob, isUte2TopologyResult } from "../../../packages/contracts/ute2-topology";
import { consistentUte2TopologyResult } from "../../../packages/models/ute2-topology";
import { assertUte2EdgeJob, isUte2EdgeResult, type Ute2EdgeRequest } from "../../../packages/contracts/ute2-edge";
import { consistentUte2EdgeResult, ute2EdgeJob } from "../../../packages/models/ute2-edge";
import {isIsingQuenchRequest} from "../../../packages/contracts/ising-quench";
import {verifyQecRepetitionStudy, type QecRepetitionStudy} from "../../../packages/contracts/qec-repetition";
import { readSceneBundle, writeSceneBundle } from "../../../packages/quantum-scene/bundle";
import {openStreamBundle} from "../../../packages/quantum-scene/stream-bundle";
import { assertExampleRequest, sceneExample } from "../../../packages/quantum-scene/examples";
import { consistentTopologyResult } from "../../../packages/models/topology";
import { consistentTwoLevelSpectrum } from "../../../packages/models/two-level-spectrum";
import { consistentOscillatorResult } from "../../../packages/models/oscillator";
import { consistentAnharmonicResult } from "../../../packages/models/oscillator-anharmonic";
import { cloneSavedJob, savedRerunPreflight } from "../../../packages/models/saved-rerun";
import { atlasEntry, atlasUrl } from "../../../packages/atlas";
import { assertJob, assertWorkspaceSnapshot, isQuantumResult,
  type RunExportFormat, type WorkspaceSnapshot } from "../../../packages/contracts";

const worker = new WorkerSupervisor(app.isPackaged ? process.resourcesPath : join(__dirname, ".."));
const companionRoot = app.isPackaged ? join(process.resourcesPath, "rb87-companion", "Chapters") :
  join(__dirname, "..", "docs", "source-material", "rb87-companion", "Chapters");
const sceneStreams=new Map<string,Awaited<ReturnType<typeof openStreamBundle>>>();
let integrationBus: Awaited<ReturnType<typeof startLocalIntegrationBus>> | null = null;
function trusted(event: IpcMainInvokeEvent) {
  // Renderer history changes only the fragment; the bundled file itself must remain exact.
  const documentUrl=event.senderFrame?.url.split("#",1)[0];
  if (
    event.senderFrame !== event.sender.mainFrame ||
    documentUrl !== pathToFileURL(join(__dirname, "index.html")).href
  )
    throw new Error("Untrusted IPC sender");
}

app.setName("Quantum Hamiltonian Lab");
let sourceRunIntent: ReturnType<typeof sourceRunLaunchArguments> = null;
let sourceRunArgumentError: string | null = null;
try { sourceRunIntent = sourceRunLaunchArguments(process.argv); }
catch (error) { sourceRunArgumentError = error instanceof Error ? error.message : String(error); }
// Acceptance uses a fresh profile; ordinary launches retain the existing path.
if(process.env.QLAB_TEST_PROFILE){
  if(!isAbsolute(process.env.QLAB_TEST_PROFILE))throw new Error("Test profile must be an absolute existing directory");
  app.setPath("userData",process.env.QLAB_TEST_PROFILE);
}
function createWindow() {
  const win = new BrowserWindow({
    width: 1380,
    height: 900,
    minWidth: 1050,
    minHeight: 700,
    backgroundColor: "#10151d",
    title: "Quantum Hamiltonian Lab",
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, "preload.cjs"),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event) => event.preventDefault());
  win.webContents.on("will-attach-webview", (event) => event.preventDefault());
  void win.loadFile(join(__dirname, "index.html"));
}
app.whenReady().then(() => {
  let running = false;
  let importedScene: { directory: string; fingerprint: string } | null = null;
  const artifactDir = join(app.getPath("userData"), "artifacts");
  const sharedStore = new SharedArtifactStore();
  const runs = new RunStore(join(app.getPath("userData"), "runs"), artifactDir,
    (saved, resultSha256) => integrationBus?.publishRun(saved.runId, resultSha256, saved.model), sharedStore);
  const qecRuns = new QecRepetitionRunStore(join(app.getPath("userData"), "qec-repetition-runs"));
  const boseHubbardRuns = new BoseHubbardRunStore(join(app.getPath("userData"), "bose-hubbard-runs"));
  const boseChainRuns = new BoseChainRunStore(join(app.getPath("userData"), "bose-chain-runs"));
  const spatialDoubleWellRuns = new SpatialDoubleWellRunStore(join(app.getPath("userData"), "spatial-double-well-runs"));
  const spatialWellBarrierRuns = new SpatialWellBarrierRunStore(join(app.getPath("userData"), "spatial-well-barrier-runs"));
  const spatialWellDynamicsRuns = new SpatialWellDynamicsRunStore(join(app.getPath("userData"), "spatial-well-dynamics-runs"), spatialWellBarrierRuns);
  const spatialWellSweepRuns = new SpatialWellSweepRunStore(join(app.getPath("userData"), "spatial-well-sweep-runs"), spatialWellBarrierRuns);
  const spatialWellInterferenceRuns = new SpatialWellInterferenceRunStore(join(app.getPath("userData"), "spatial-well-interference-runs"), spatialWellBarrierRuns);
  const spatialWellInterferenceMapRuns = new SpatialWellInterferenceMapRunStore(join(app.getPath("userData"), "spatial-well-interference-map-runs"), spatialWellBarrierRuns);
  const spatialWellMultilevelRuns = new SpatialWellMultilevelRunStore(join(app.getPath("userData"), "spatial-well-multilevel-runs"), spatialWellInterferenceMapRuns, spatialWellBarrierRuns);
  const spatialWellMovingBasisRuns = new SpatialWellMovingBasisRunStore(join(app.getPath("userData"), "spatial-well-moving-basis-runs"), spatialWellMultilevelRuns, spatialWellInterferenceMapRuns);
  const spatialWellPathwaysRuns = new SpatialWellPathwaysRunStore(join(app.getPath("userData"), "spatial-well-pathways-runs"), spatialWellMovingBasisRuns, spatialWellMultilevelRuns, spatialWellInterferenceMapRuns);
  const spatialWellValidityAtlasRuns = new SpatialWellValidityAtlasRunStore(join(app.getPath("userData"), "spatial-well-validity-atlas-runs"), spatialWellInterferenceMapRuns, spatialWellBarrierRuns);
  const spatialWellShapedCrossingsRuns = new SpatialWellShapedCrossingsRunStore(join(app.getPath("userData"), "spatial-well-shaped-crossings-runs"), spatialWellInterferenceMapRuns, spatialWellBarrierRuns);
  const spatialWellPulseSearchRuns = new SpatialWellPulseSearchRunStore(join(app.getPath("userData"), "spatial-well-pulse-search-runs"), spatialWellShapedCrossingsRuns, spatialWellInterferenceMapRuns, spatialWellBarrierRuns);
  const spatialWellPulseRobustnessRuns = new SpatialWellPulseRobustnessRunStore(join(app.getPath("userData"), "spatial-well-pulse-robustness-runs"), spatialWellPulseSearchRuns, spatialWellShapedCrossingsRuns, spatialWellInterferenceMapRuns, spatialWellBarrierRuns);
  const spatialWellReturnFidelityRuns = new SpatialWellReturnFidelityRunStore(join(app.getPath("userData"), "spatial-well-return-fidelity-runs"), spatialWellPulseRobustnessRuns, spatialWellPulseSearchRuns, spatialWellShapedCrossingsRuns, spatialWellInterferenceMapRuns, spatialWellBarrierRuns);
  const spatialWellReturnPhaseRuns = new SpatialWellReturnPhaseRunStore(join(app.getPath("userData"), "spatial-well-return-phase-runs"), spatialWellReturnFidelityRuns, spatialWellPulseSearchRuns, spatialWellShapedCrossingsRuns, spatialWellInterferenceMapRuns, spatialWellBarrierRuns);
  const spatialWellAsymmetricReturnRuns = new SpatialWellAsymmetricReturnRunStore(join(app.getPath("userData"), "spatial-well-asymmetric-return-runs"), spatialWellReturnPhaseRuns, spatialWellPulseSearchRuns, spatialWellShapedCrossingsRuns, spatialWellInterferenceMapRuns, spatialWellBarrierRuns);
  const spatialWellHoldDetuningRuns = new SpatialWellHoldDetuningRunStore(join(app.getPath("userData"), "spatial-well-hold-detuning-runs"), spatialWellAsymmetricReturnRuns, spatialWellPulseSearchRuns, spatialWellShapedCrossingsRuns, spatialWellInterferenceMapRuns, spatialWellBarrierRuns);
  const spatialWellControlAtlasRuns = new SpatialWellControlAtlasRunStore(join(app.getPath("userData"), "spatial-well-control-atlas-runs"), spatialWellHoldDetuningRuns, spatialWellAsymmetricReturnRuns, spatialWellReturnPhaseRuns, spatialWellReturnFidelityRuns, spatialWellPulseSearchRuns, spatialWellShapedCrossingsRuns, spatialWellInterferenceMapRuns, spatialWellBarrierRuns);
  const spatialWellShortlistRobustnessRuns = new SpatialWellShortlistRobustnessRunStore(join(app.getPath("userData"), "spatial-well-shortlist-robustness-runs"), spatialWellControlAtlasRuns, spatialWellPulseSearchRuns, spatialWellShapedCrossingsRuns, spatialWellInterferenceMapRuns, spatialWellBarrierRuns);
  const spatialWellTimingSensitivityRuns = new SpatialWellTimingSensitivityRunStore(join(app.getPath("userData"), "spatial-well-timing-sensitivity-runs"), spatialWellShortlistRobustnessRuns, spatialWellControlAtlasRuns, spatialWellShapedCrossingsRuns, spatialWellInterferenceMapRuns, spatialWellBarrierRuns);
  const spatialWellRobustSelectionRuns = new SpatialWellRobustSelectionRunStore(join(app.getPath("userData"), "spatial-well-robust-selection-runs"), spatialWellTimingSensitivityRuns, spatialWellShortlistRobustnessRuns, spatialWellControlAtlasRuns, spatialWellPulseSearchRuns, spatialWellShapedCrossingsRuns, spatialWellInterferenceMapRuns, spatialWellBarrierRuns);
  const spatialWellFinalistFringesRuns = new SpatialWellFinalistFringesRunStore(join(app.getPath("userData"), "spatial-well-finalist-fringes-runs"), spatialWellRobustSelectionRuns, spatialWellControlAtlasRuns, spatialWellShapedCrossingsRuns, spatialWellInterferenceMapRuns, spatialWellBarrierRuns);
  const spatialWellFringeFeaturesRuns = new SpatialWellFringeFeaturesRunStore(join(app.getPath("userData"), "spatial-well-fringe-features-runs"), spatialWellFinalistFringesRuns);
  const spatialWellTransientLevelsRuns = new SpatialWellTransientLevelsRunStore(join(app.getPath("userData"), "spatial-well-transient-levels-runs"), spatialWellFinalistFringesRuns, spatialWellControlAtlasRuns, spatialWellShapedCrossingsRuns, spatialWellInterferenceMapRuns);
  const boseChainQuenches = new BoseChainQuenchRunStore(join(app.getPath("userData"), "bose-chain-quenches"), boseChainRuns);
  const boseChainMeasurements = new BoseChainMeasurementRunStore(join(app.getPath("userData"), "bose-chain-measurements"), boseChainQuenches);
  const boseChainOpenRuns = new BoseChainOpenRunStore(join(app.getPath("userData"), "bose-chain-open-runs"), boseChainQuenches);
  const boseChainTrajectoryRuns = new BoseChainTrajectoryRunStore(join(app.getPath("userData"), "bose-chain-trajectories"), boseChainQuenches, boseChainOpenRuns);
  const boseChainObservationRuns = new BoseChainObservationRunStore(join(app.getPath("userData"), "bose-chain-observations"), boseChainTrajectoryRuns);
  const boseChainPhotonProxyRuns = new BoseChainPhotonProxyRunStore(join(app.getPath("userData"), "bose-chain-photon-proxies"), boseChainTrajectoryRuns);
  const boseChainImageRuns = new BoseChainImageRunStore(join(app.getPath("userData"), "bose-chain-images"), boseChainTrajectoryRuns);
  const boseChainEntanglementRuns = new BoseChainEntanglementRunStore(join(app.getPath("userData"), "bose-chain-entanglements"), boseChainQuenches);
  const boseChainBackactionRuns = new BoseChainBackactionRunStore(join(app.getPath("userData"), "bose-chain-backactions"), boseChainQuenches, boseChainEntanglementRuns);
  const monitoredDimerSourceRoot=app.isPackaged ? join(process.resourcesPath,"rb87-companion","Chapter_VIII") :
    join(__dirname,"..","docs","source-material","rb87-companion","Chapter_VIII");
  const monitoredDimers=new MonitoredDimerRunStore(join(app.getPath("userData"),"rb87-monitored-dimers"),monitoredDimerSourceRoot);
  const preparations=new PreparationRunStore(join(app.getPath("userData"),"rb87-preparations"),monitoredDimerSourceRoot);
  const landauRuns = new LandauRunStore(join(app.getPath("userData"), "landau-runs"));
  const bdgSectorRuns = new BdGSectorRunStore(join(app.getPath("userData"), "bdg-sector-runs"));
  const latticePairingRuns = new LatticePairingRunStore(join(app.getPath("userData"), "lattice-pairing-runs"));
  const ute2TopologyRuns = new Ute2TopologyRunStore(join(app.getPath("userData"), "ute2-topology-runs"));
  const ute2EdgeRuns = new Ute2EdgeRunStore(join(app.getPath("userData"), "ute2-edge-runs"), ute2TopologyRuns);
  const ute2Scenes = new Ute2SceneProducer(landauRuns,bdgSectorRuns,latticePairingRuns,ute2TopologyRuns,ute2EdgeRuns);
  ipcMain.handle("quantum:export-ute2-scene", async(event,kind:unknown,runId:unknown)=>{
    trusted(event);
    if(!["landau","bdg","lattice","topology","edge"].includes(kind as string)||typeof runId!=="string")
      throw new Error("Invalid UTe2 scene source");
    await ute2Scenes.build(kind as Ute2SceneKind,runId);
    const selection=await dialog.showOpenDialog({title:"Choose parent folder for a verified UTe2 scene bundle",properties:["openDirectory"]});
    if(selection.canceled||!selection.filePaths[0])return null;
    return ute2Scenes.export(kind as Ute2SceneKind,runId,selection.filePaths[0]);
  });
  ipcMain.handle("quantum:ute2-edge-run", async (event, value: unknown) => {
    trusted(event);
    if (!value || typeof value !== "object") throw new Error("Invalid class-D edge request");
    const request = value as Partial<Ute2EdgeRequest>;
    if (typeof request.sourceRunId !== "string" ||
        typeof request.sourceResultSha256 !== "string" ||
        !/^[a-f0-9]{64}$/.test(request.sourceResultSha256) ||
        ![12,16,20].includes(request.width as number)) throw new Error("Invalid class-D edge request");
    const {result: bulk, resultSha256} = await ute2TopologyRuns.getVerified(request.sourceRunId);
    if (resultSha256 !== request.sourceResultSha256 || bulk.invariantStatus !== "defined" || bulk.chern === null)
      throw new Error("Qualified class-D bulk source is unavailable or changed");
    const job = ute2EdgeJob({runId:request.sourceRunId,resultSha256},bulk,request.width!,`edge-${randomUUID()}`);
    assertUte2EdgeJob(job);
    if (worker.status.state !== "READY") throw new Error("Worker is not ready");
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try {
      const result = await worker.request("quantum.ute2Edge", job, 30000);
      if (!isUte2EdgeResult(result) || !consistentUte2EdgeResult(job,result))
        throw new Error("Worker returned an invalid class-D edge result");
      await ute2EdgeRuns.record(job,result);
      return result;
    } finally { running = false; }
  });
  ipcMain.handle("quantum:list-ute2-edge-runs", event => {
    trusted(event); return ute2EdgeRuns.list();
  });
  ipcMain.handle("quantum:get-ute2-edge-run", (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid class-D edge run ID");
    return ute2EdgeRuns.get(runId);
  });
  ipcMain.handle("quantum:ute2-topology-run", async (event, value: unknown) => {
    trusted(event);
    assertUte2TopologyJob(value);
    if (worker.status.state !== "READY") throw new Error("Worker is not ready");
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try {
      const result = await worker.request("quantum.ute2Topology", value, 30000);
      if (!isUte2TopologyResult(result) || !consistentUte2TopologyResult(value, result))
        throw new Error("Worker returned an invalid class-D toy result");
      await ute2TopologyRuns.record(value, result);
      return result;
    } finally { running = false; }
  });
  ipcMain.handle("quantum:list-ute2-topology-runs", event => {
    trusted(event); return ute2TopologyRuns.list();
  });
  ipcMain.handle("quantum:get-ute2-topology-run", (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid class-D toy run ID");
    return ute2TopologyRuns.get(runId);
  });
  ipcMain.handle("quantum:lattice-pairing-run", async (event, value: unknown) => {
    trusted(event);
    assertLatticePairingJob(value);
    if (worker.status.state !== "READY") throw new Error("Worker is not ready");
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try {
      const result = await worker.request("quantum.latticePairing", value, 30000);
      if (!isLatticePairingResult(result) || !consistentLatticePairingResult(value, result))
        throw new Error("Worker returned an invalid lattice pairing result");
      await latticePairingRuns.record(value, result);
      return result;
    } finally { running = false; }
  });
  ipcMain.handle("quantum:list-lattice-pairing-runs", event => {
    trusted(event); return latticePairingRuns.list();
  });
  ipcMain.handle("quantum:get-lattice-pairing-run", (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid lattice pairing run ID");
    return latticePairingRuns.get(runId);
  });
  ipcMain.handle("quantum:bdg-sector-run", async (event, value: unknown) => {
    trusted(event);
    assertBdGSectorJob(value);
    if (worker.status.state !== "READY") throw new Error("Worker is not ready");
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try {
      const result = await worker.request("quantum.bdgSector", value, 30000);
      if (!isBdGSectorResult(result) || !consistentBdGSectorResult(value, result))
        throw new Error("Worker returned an invalid BdG sector result");
      await bdgSectorRuns.record(value, result);
      return result;
    } finally { running = false; }
  });
  ipcMain.handle("quantum:list-bdg-sector-runs", event => {
    trusted(event); return bdgSectorRuns.list();
  });
  ipcMain.handle("quantum:get-bdg-sector-run", (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid BdG sector run ID");
    return bdgSectorRuns.get(runId);
  });
  ipcMain.handle("quantum:landau-run", async (event, value: unknown) => {
    trusted(event);
    assertLandauJob(value);
    if (worker.status.state !== "READY") throw new Error("Worker is not ready");
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try {
      const result = await worker.request("quantum.landau", value, 30000);
      if (!isLandauResult(result) || !consistentLandauResult(value, result))
        throw new Error("Worker returned an invalid Landau result");
      await landauRuns.record(value, result);
      return result;
    } finally { running = false; }
  });
  ipcMain.handle("quantum:list-landau-runs", event => {
    trusted(event); return landauRuns.list();
  });
  ipcMain.handle("quantum:get-landau-run", (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid Landau run ID");
    return landauRuns.get(runId);
  });
  ipcMain.handle("quantum:bose-hubbard-run", async (event, value: unknown) => {
    trusted(event);
    assertBoseHubbardJob(value);
    if (worker.status.state !== "READY" || !worker.status.capabilities?.engines.native.available)
      throw new Error("Native worker is not ready");
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try {
      const output = await worker.request("quantum.boseHubbard", value, 60000);
      if (!isBoseHubbardResult(output) || !consistentBoseHubbardResult(value, output))
        throw new Error("Worker returned an invalid Bose-Hubbard result");
      await boseHubbardRuns.record(value, output);
      return output;
    } finally { running = false; }
  });
  ipcMain.handle("quantum:list-bose-hubbard-runs", event => {
    trusted(event); return boseHubbardRuns.list();
  });
  ipcMain.handle("quantum:get-bose-hubbard-run", (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid dimer run ID");
    return boseHubbardRuns.get(runId);
  });
  ipcMain.handle("quantum:bose-chain-run", async (event, value: unknown) => {
    trusted(event);
    assertBoseChainJob(value);
    if (worker.status.state !== "READY" || !worker.status.capabilities?.engines.native.available)
      throw new Error("Native worker is not ready");
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try {
      const output = await worker.request("quantum.boseChain", value, 60000);
      if (!isBoseChainResult(output) || !consistentBoseChainResult(value, output))
        throw new Error("Worker returned an invalid Bose–Hubbard chain result");
      await boseChainRuns.record(value, output);
      return output;
    } finally { running = false; }
  });
  ipcMain.handle("quantum:list-bose-chain-runs", event => {
    trusted(event); return boseChainRuns.list();
  });
  ipcMain.handle("quantum:get-bose-chain-run", (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid chain run ID");
    return boseChainRuns.get(runId);
  });
  ipcMain.handle("quantum:spatial-double-well-run", async (event, value: unknown) => {
    trusted(event);
    assertSpatialDoubleWellJob(value);
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try { return await spatialDoubleWellRuns.run(value); }
    finally { running = false; }
  });
  ipcMain.handle("quantum:list-spatial-double-well-runs", event => {
    trusted(event); return spatialDoubleWellRuns.list();
  });
  ipcMain.handle("quantum:get-spatial-double-well-run", (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid spatial double-well run ID");
    return spatialDoubleWellRuns.get(runId);
  });
  ipcMain.handle("quantum:spatial-well-barriers-run", async (event, value: unknown) => {
    trusted(event);
    assertSpatialWellBarrierJob(value);
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try { return await spatialWellBarrierRuns.run(value); }
    finally { running = false; }
  });
  ipcMain.handle("quantum:list-spatial-well-barrier-runs", event => {
    trusted(event); return spatialWellBarrierRuns.list();
  });
  ipcMain.handle("quantum:get-spatial-well-barrier-run", async (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid spatial barrier run ID");
    return (await spatialWellBarrierRuns.get(runId)).result;
  });
  ipcMain.handle("quantum:spatial-well-dynamics-run", async (event, value: unknown) => {
    trusted(event);
    assertSpatialWellDynamicsRequest(value);
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try { return await spatialWellDynamicsRuns.run(value); }
    finally { running = false; }
  });
  ipcMain.handle("quantum:list-spatial-well-dynamics-runs", event => {
    trusted(event); return spatialWellDynamicsRuns.list();
  });
  ipcMain.handle("quantum:get-spatial-well-dynamics-run", async (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid spatial dynamics run ID");
    return (await spatialWellDynamicsRuns.get(runId)).result;
  });
  ipcMain.handle("quantum:spatial-well-sweep-run", async (event, value: unknown) => {
    trusted(event);
    assertSpatialWellSweepRequest(value);
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try { return await spatialWellSweepRuns.run(value); }
    finally { running = false; }
  });
  ipcMain.handle("quantum:list-spatial-well-sweep-runs", event => {
    trusted(event); return spatialWellSweepRuns.list();
  });
  ipcMain.handle("quantum:get-spatial-well-sweep-run", async (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid spatial sweep run ID");
    return (await spatialWellSweepRuns.get(runId)).result;
  });
  ipcMain.handle("quantum:spatial-well-interference-run", async (event, value: unknown) => {
    trusted(event);
    assertSpatialWellInterferenceRequest(value);
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try { return await spatialWellInterferenceRuns.run(value); }
    finally { running = false; }
  });
  ipcMain.handle("quantum:list-spatial-well-interference-runs", event => {
    trusted(event); return spatialWellInterferenceRuns.list();
  });
  ipcMain.handle("quantum:get-spatial-well-interference-run", async (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid round-trip run ID");
    return (await spatialWellInterferenceRuns.get(runId)).result;
  });
  ipcMain.handle("quantum:spatial-well-interference-map-run", async (event, value: unknown) => {
    trusted(event);
    assertSpatialWellInterferenceMapRequest(value);
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try { return await spatialWellInterferenceMapRuns.run(value); }
    finally { running = false; }
  });
  ipcMain.handle("quantum:list-spatial-well-interference-map-runs", event => {
    trusted(event); return spatialWellInterferenceMapRuns.list();
  });
  ipcMain.handle("quantum:get-spatial-well-interference-map-run", async (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid rate–hold map run ID");
    return (await spatialWellInterferenceMapRuns.get(runId)).result;
  });
  ipcMain.handle("quantum:spatial-well-multilevel-run", async (event, value: unknown) => {
    trusted(event);
    assertSpatialWellMultilevelRequest(value);
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try { return await spatialWellMultilevelRuns.run(value); }
    finally { running = false; }
  });
  ipcMain.handle("quantum:list-spatial-well-multilevel-runs", event => {
    trusted(event); return spatialWellMultilevelRuns.list();
  });
  ipcMain.handle("quantum:get-spatial-well-multilevel-run", async (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid multilevel run ID");
    return (await spatialWellMultilevelRuns.get(runId)).result;
  });
  ipcMain.handle("quantum:spatial-well-moving-basis-run", async (event, value: unknown) => {
    trusted(event);
    assertSpatialWellMovingBasisRequest(value);
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try { return await spatialWellMovingBasisRuns.run(value); }
    finally { running = false; }
  });
  ipcMain.handle("quantum:list-spatial-well-moving-basis-runs", event => {
    trusted(event); return spatialWellMovingBasisRuns.list();
  });
  ipcMain.handle("quantum:get-spatial-well-moving-basis-run", async (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid moving-basis run ID");
    return (await spatialWellMovingBasisRuns.get(runId)).result;
  });
  ipcMain.handle("quantum:spatial-well-pathways-run", async (event, value: unknown) => {
    trusted(event);
    assertSpatialWellPathwaysRequest(value);
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try { return await spatialWellPathwaysRuns.run(value); }
    finally { running = false; }
  });
  ipcMain.handle("quantum:list-spatial-well-pathways-runs", event => {
    trusted(event); return spatialWellPathwaysRuns.list();
  });
  ipcMain.handle("quantum:get-spatial-well-pathways-run", async (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid pathway run ID");
    return (await spatialWellPathwaysRuns.get(runId)).result;
  });
  ipcMain.handle("quantum:spatial-well-validity-atlas-run", async (event, value: unknown) => {
    trusted(event);
    assertSpatialWellValidityAtlasRequest(value);
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try { return await spatialWellValidityAtlasRuns.run(value); }
    finally { running = false; }
  });
  ipcMain.handle("quantum:list-spatial-well-validity-atlas-runs", event => {
    trusted(event); return spatialWellValidityAtlasRuns.list();
  });
  ipcMain.handle("quantum:get-spatial-well-validity-atlas-run", async (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid validity atlas run ID");
    return (await spatialWellValidityAtlasRuns.get(runId)).result;
  });
  ipcMain.handle("quantum:spatial-well-shaped-crossings-run", async (event, value: unknown) => {
    trusted(event);
    assertSpatialWellShapedCrossingsRequest(value);
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try { return await spatialWellShapedCrossingsRuns.run(value); }
    finally { running = false; }
  });
  ipcMain.handle("quantum:list-spatial-well-shaped-crossings-runs", event => {
    trusted(event); return spatialWellShapedCrossingsRuns.list();
  });
  ipcMain.handle("quantum:get-spatial-well-shaped-crossings-run", async (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid shaped crossing run ID");
    return (await spatialWellShapedCrossingsRuns.get(runId)).result;
  });
  ipcMain.handle("quantum:spatial-well-pulse-search-run", async (event, value: unknown) => {
    trusted(event);
    assertSpatialWellPulseSearchRequest(value);
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try { return await spatialWellPulseSearchRuns.run(value); }
    finally { running = false; }
  });
  ipcMain.handle("quantum:list-spatial-well-pulse-search-runs", event => {
    trusted(event); return spatialWellPulseSearchRuns.list();
  });
  ipcMain.handle("quantum:get-spatial-well-pulse-search-run", async (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid pulse search run ID");
    return (await spatialWellPulseSearchRuns.get(runId)).result;
  });
  ipcMain.handle("quantum:spatial-well-pulse-robustness-run", async (event, value: unknown) => {
    trusted(event);
    assertSpatialWellPulseRobustnessRequest(value);
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try { return await spatialWellPulseRobustnessRuns.run(value); }
    finally { running = false; }
  });
  ipcMain.handle("quantum:list-spatial-well-pulse-robustness-runs", event => {
    trusted(event); return spatialWellPulseRobustnessRuns.list();
  });
  ipcMain.handle("quantum:get-spatial-well-pulse-robustness-run", async (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid pulse robustness run ID");
    return (await spatialWellPulseRobustnessRuns.get(runId)).result;
  });
  ipcMain.handle("quantum:spatial-well-return-fidelity-run", async (event, value: unknown) => {
    trusted(event);
    assertSpatialWellReturnFidelityRequest(value);
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try { return await spatialWellReturnFidelityRuns.run(value); }
    finally { running = false; }
  });
  ipcMain.handle("quantum:list-spatial-well-return-fidelity-runs", event => {
    trusted(event); return spatialWellReturnFidelityRuns.list();
  });
  ipcMain.handle("quantum:get-spatial-well-return-fidelity-run", async (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid return fidelity run ID");
    return (await spatialWellReturnFidelityRuns.get(runId)).result;
  });
  ipcMain.handle("quantum:spatial-well-return-phase-run", async (event, value: unknown) => {
    trusted(event);
    assertSpatialWellReturnPhaseRequest(value);
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try { return await spatialWellReturnPhaseRuns.run(value); }
    finally { running = false; }
  });
  ipcMain.handle("quantum:list-spatial-well-return-phase-runs", event => {
    trusted(event); return spatialWellReturnPhaseRuns.list();
  });
  ipcMain.handle("quantum:get-spatial-well-return-phase-run", async (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid return phase run ID");
    return (await spatialWellReturnPhaseRuns.get(runId)).result;
  });
  ipcMain.handle("quantum:spatial-well-asymmetric-return-run", async (event, value: unknown) => {
    trusted(event);
    assertSpatialWellAsymmetricReturnRequest(value);
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try { return await spatialWellAsymmetricReturnRuns.run(value); }
    finally { running = false; }
  });
  ipcMain.handle("quantum:list-spatial-well-asymmetric-return-runs", event => {
    trusted(event); return spatialWellAsymmetricReturnRuns.list();
  });
  ipcMain.handle("quantum:get-spatial-well-asymmetric-return-run", async (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid asymmetric return run ID");
    return (await spatialWellAsymmetricReturnRuns.get(runId)).result;
  });
  ipcMain.handle("quantum:spatial-well-hold-detuning-run", async (event, value: unknown) => {
    trusted(event);
    assertSpatialWellHoldDetuningRequest(value);
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try { return await spatialWellHoldDetuningRuns.run(value); }
    finally { running = false; }
  });
  ipcMain.handle("quantum:list-spatial-well-hold-detuning-runs", event => {
    trusted(event); return spatialWellHoldDetuningRuns.list();
  });
  ipcMain.handle("quantum:get-spatial-well-hold-detuning-run", async (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid hold-detuning run ID");
    return (await spatialWellHoldDetuningRuns.get(runId)).result;
  });
  ipcMain.handle("quantum:spatial-well-control-atlas-run", async (event, value: unknown) => {
    trusted(event);
    assertSpatialWellControlAtlasRequest(value);
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try { return await spatialWellControlAtlasRuns.run(value); }
    finally { running = false; }
  });
  ipcMain.handle("quantum:list-spatial-well-control-atlas-runs", event => {
    trusted(event); return spatialWellControlAtlasRuns.list();
  });
  ipcMain.handle("quantum:get-spatial-well-control-atlas-run", async (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid control-atlas run ID");
    return (await spatialWellControlAtlasRuns.get(runId)).result;
  });
  ipcMain.handle("quantum:spatial-well-shortlist-robustness-run", async (event, value: unknown) => {
    trusted(event);
    assertSpatialWellShortlistRobustnessRequest(value);
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try { return await spatialWellShortlistRobustnessRuns.run(value); }
    finally { running = false; }
  });
  ipcMain.handle("quantum:list-spatial-well-shortlist-robustness-runs", event => {
    trusted(event); return spatialWellShortlistRobustnessRuns.list();
  });
  ipcMain.handle("quantum:get-spatial-well-shortlist-robustness-run", async (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid shortlist robustness run ID");
    return (await spatialWellShortlistRobustnessRuns.get(runId)).result;
  });
  ipcMain.handle("quantum:spatial-well-timing-sensitivity-run", async (event, value: unknown) => {
    trusted(event);
    assertSpatialWellTimingSensitivityRequest(value);
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try { return await spatialWellTimingSensitivityRuns.run(value); }
    finally { running = false; }
  });
  ipcMain.handle("quantum:list-spatial-well-timing-sensitivity-runs", event => {
    trusted(event); return spatialWellTimingSensitivityRuns.list();
  });
  ipcMain.handle("quantum:get-spatial-well-timing-sensitivity-run", async (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid timing run ID");
    return (await spatialWellTimingSensitivityRuns.get(runId)).result;
  });
  ipcMain.handle("quantum:spatial-well-robust-selection-run", async (event, value: unknown) => {
    trusted(event);
    assertSpatialWellRobustSelectionRequest(value);
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try { return await spatialWellRobustSelectionRuns.run(value); }
    finally { running = false; }
  });
  ipcMain.handle("quantum:list-spatial-well-robust-selection-runs", event => {
    trusted(event); return spatialWellRobustSelectionRuns.list();
  });
  ipcMain.handle("quantum:get-spatial-well-robust-selection-run", async (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid robust-selection run ID");
    return (await spatialWellRobustSelectionRuns.get(runId)).result;
  });
  ipcMain.handle("quantum:spatial-well-finalist-fringes-run", async (event, value: unknown) => {
    trusted(event);
    assertSpatialWellFinalistFringesRequest(value);
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try { return await spatialWellFinalistFringesRuns.run(value); }
    finally { running = false; }
  });
  ipcMain.handle("quantum:list-spatial-well-finalist-fringes-runs", event => {
    trusted(event); return spatialWellFinalistFringesRuns.list();
  });
  ipcMain.handle("quantum:get-spatial-well-finalist-fringes-run", async (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid finalist fringe run ID");
    return (await spatialWellFinalistFringesRuns.get(runId)).result;
  });
  ipcMain.handle("quantum:spatial-well-fringe-features-run", async (event, value: unknown) => {
    trusted(event);
    assertSpatialWellFringeFeaturesRequest(value);
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try { return await spatialWellFringeFeaturesRuns.run(value); }
    finally { running = false; }
  });
  ipcMain.handle("quantum:list-spatial-well-fringe-features-runs", event => {
    trusted(event); return spatialWellFringeFeaturesRuns.list();
  });
  ipcMain.handle("quantum:get-spatial-well-fringe-features-run", async (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid fringe features run ID");
    return (await spatialWellFringeFeaturesRuns.get(runId)).result;
  });
  ipcMain.handle("quantum:spatial-well-transient-levels-run", async (event, value: unknown) => {
    trusted(event);
    assertSpatialWellTransientLevelsRequest(value);
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try { return await spatialWellTransientLevelsRuns.run(value); }
    finally { running = false; }
  });
  ipcMain.handle("quantum:list-spatial-well-transient-levels-runs", event => {
    trusted(event); return spatialWellTransientLevelsRuns.list();
  });
  ipcMain.handle("quantum:get-spatial-well-transient-levels-run", async (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid transient-level run ID");
    return (await spatialWellTransientLevelsRuns.get(runId)).result;
  });
  ipcMain.handle("quantum:bose-chain-quench-run", async (event, request: unknown) => {
    trusted(event);
    if (!isBoseChainQuenchRequest(request)) throw new Error("Invalid bounded chain quench request");
    if (worker.status.state !== "READY" || !worker.status.capabilities?.engines.native.available)
      throw new Error("Native worker is not ready");
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try {
      const source = await boseChainRuns.verified(request.sourceRunId);
      if (source.resultSha256 !== request.sourceResultSha256)
        throw new Error("Chain source changed after quench selection");
      const job = boseChainQuenchJob(source.result, source.resultSha256, request, `bhq-${randomUUID()}`);
      const output = await worker.request("quantum.boseChainQuench", job, 60000);
      if (!isBoseChainQuenchResult(output) || !consistentBoseChainQuenchResult(job, output))
        throw new Error("Worker returned an invalid Bose–Hubbard quench result");
      await boseChainQuenches.record(job, output);
      return output;
    } finally { running = false; }
  });
  ipcMain.handle("quantum:list-bose-chain-quenches", event => {
    trusted(event); return boseChainQuenches.list();
  });
  ipcMain.handle("quantum:get-bose-chain-quench", (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid chain quench run ID");
    return boseChainQuenches.get(runId);
  });
  ipcMain.handle("quantum:bose-chain-entanglement-run", async (event, request: unknown) => {
    trusted(event);
    if (!isBoseChainEntanglementRequest(request)) throw new Error("Invalid bounded entanglement request");
    const source = await boseChainQuenches.verified(request.sourceRunId);
    if (source.resultSha256 !== request.sourceResultSha256)
      throw new Error("Quench source changed after entanglement selection");
    const result = boseChainEntanglement(source.result, source.resultSha256,
      `bhe-${randomUUID()}`, new Date().toISOString());
    await boseChainEntanglementRuns.record(request, result);
    return result;
  });
  ipcMain.handle("quantum:list-bose-chain-entanglements", event => {
    trusted(event); return boseChainEntanglementRuns.list();
  });
  ipcMain.handle("quantum:get-bose-chain-entanglement", (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid entanglement run ID");
    return boseChainEntanglementRuns.get(runId);
  });
  ipcMain.handle("quantum:bose-chain-backaction-run", async (event, request: unknown) => {
    trusted(event);
    if (!isBoseChainBackactionRequest(request)) throw new Error("Invalid bounded backaction request");
    const [quench,entanglement]=await Promise.all([
      boseChainQuenches.verified(request.sourceRunId),
      boseChainEntanglementRuns.verified(request.entanglementRunId)]);
    if(quench.resultSha256!==request.sourceResultSha256||
       entanglement.resultSha256!==request.entanglementResultSha256)
      throw new Error("Backaction source changed after selection");
    const result=boseChainBackaction(quench.result,quench.resultSha256,
      entanglement.result,entanglement.resultSha256,request,
      `bhb-${randomUUID()}`,new Date().toISOString());
    await boseChainBackactionRuns.record(request,result);
    return result;
  });
  ipcMain.handle("quantum:list-bose-chain-backactions", event => {
    trusted(event);return boseChainBackactionRuns.list();
  });
  ipcMain.handle("quantum:get-bose-chain-backaction", (event, runId: unknown) => {
    trusted(event);
    if(typeof runId!=="string")throw new Error("Invalid backaction run ID");
    return boseChainBackactionRuns.get(runId);
  });
  ipcMain.handle("quantum:rb87-monitored-dimer-run",async(event,request:unknown)=>{
    trusted(event);
    if(!isMonitoredDimerRequest(request))throw new Error("Invalid bounded monitored dimer request");
    if(running)throw new Error("A calculation is already running");
    running=true;
    try{
      const pinned=await monitoredDimers.source();
      const result=monitoredDimer(request,pinned.source,pinned.archive,
        `rbm-${randomUUID()}`,new Date().toISOString());
      await monitoredDimers.record(request,result);
      return result;
    }finally{running=false;}
  });
  ipcMain.handle("quantum:list-rb87-monitored-dimers",event=>{
    trusted(event);return monitoredDimers.list();
  });
  ipcMain.handle("quantum:get-rb87-monitored-dimer",(event,runId:unknown)=>{
    trusted(event);
    if(typeof runId!=="string")throw new Error("Invalid monitored dimer run ID");
    return monitoredDimers.get(runId);
  });
  ipcMain.handle("quantum:rb87-preparation-run",async(event,request:unknown)=>{
    trusted(event);
    if(!isPreparationRequest(request))throw new Error("Invalid bounded preparation request");
    if(running)throw new Error("A calculation is already running");
    running=true;
    try{
      const pinned=await preparations.source();
      const result=preparation(request,pinned.source,pinned.archive,
        `rbp-${randomUUID()}`,new Date().toISOString());
      await preparations.record(request,result);
      return result;
    }finally{running=false;}
  });
  ipcMain.handle("quantum:list-rb87-preparations",event=>{
    trusted(event);return preparations.list();
  });
  ipcMain.handle("quantum:get-rb87-preparation",(event,runId:unknown)=>{
    trusted(event);
    if(typeof runId!=="string")throw new Error("Invalid preparation run ID");
    return preparations.get(runId);
  });
  ipcMain.handle("quantum:bose-chain-measurement-run", async (event, request: unknown) => {
    trusted(event);
    if (!isBoseChainMeasurementRequest(request)) throw new Error("Invalid bounded measurement request");
    const source = await boseChainQuenches.verified(request.sourceRunId);
    if (source.resultSha256 !== request.sourceResultSha256)
      throw new Error("Quench source changed after measurement selection");
    const result = boseChainMeasurement(source.result, source.resultSha256, request,
      `bhm-${randomUUID()}`, new Date().toISOString());
    await boseChainMeasurements.record(request, result);
    return result;
  });
  ipcMain.handle("quantum:list-bose-chain-measurements", event => {
    trusted(event); return boseChainMeasurements.list();
  });
  ipcMain.handle("quantum:get-bose-chain-measurement", (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid measurement run ID");
    return boseChainMeasurements.get(runId);
  });
  ipcMain.handle("quantum:bose-chain-open-run", async (event, request: unknown) => {
    trusted(event);
    if (!isBoseChainOpenRequest(request)) throw new Error("Invalid bounded open-chain request");
    if (worker.status.state !== "READY" || !worker.status.capabilities?.engines.native.available)
      throw new Error("Native worker is not ready");
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try {
      const source = await boseChainQuenches.verified(request.sourceRunId);
      if (source.resultSha256 !== request.sourceResultSha256)
        throw new Error("Quench source changed after open-chain selection");
      const job = boseChainOpenJob(source.result, source.resultSha256, request, `bho-${randomUUID()}`);
      const output = await worker.request("quantum.boseChainOpen", job, 60000);
      if (!isBoseChainOpenResult(output) || !consistentBoseChainOpenResult(job, output))
        throw new Error("Worker returned an invalid open-chain result");
      await boseChainOpenRuns.record(job, output);
      return output;
    } finally { running = false; }
  });
  ipcMain.handle("quantum:list-bose-chain-open-runs", event => {
    trusted(event); return boseChainOpenRuns.list();
  });
  ipcMain.handle("quantum:get-bose-chain-open-run", (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid open-chain run ID");
    return boseChainOpenRuns.get(runId);
  });
  ipcMain.handle("quantum:bose-chain-trajectory-run", async (event, request: unknown) => {
    trusted(event);
    if (!isBoseChainTrajectoryRequest(request)) throw new Error("Invalid bounded trajectory request");
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try {
      const [source, baseline] = await Promise.all([
        boseChainQuenches.verified(request.sourceRunId), boseChainOpenRuns.verified(request.baselineRunId)]);
      const result = boseChainTrajectories(source.result, source.resultSha256,
        baseline.result, baseline.resultSha256, request, `bht-${randomUUID()}`, new Date().toISOString());
      await boseChainTrajectoryRuns.record(request, result);
      return result;
    } finally { running = false; }
  });
  ipcMain.handle("quantum:list-bose-chain-trajectories", event => {
    trusted(event); return boseChainTrajectoryRuns.list();
  });
  ipcMain.handle("quantum:get-bose-chain-trajectories", (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string") throw new Error("Invalid trajectory run ID");
    return boseChainTrajectoryRuns.get(runId);
  });
  ipcMain.handle("quantum:bose-chain-observation-run", async (event, request: unknown) => {
    trusted(event);
    if(!isBoseChainObservationRequest(request))throw new Error("Invalid bounded observation request");
    if(running||evolution.isRunning)throw new Error("A calculation is already running");
    running=true;
    try {
      const source=await boseChainTrajectoryRuns.verified(request.trajectoryRunId);
      const result=boseChainObservations(source.result,source.resultSha256,request,
        `bho-${randomUUID()}`,new Date().toISOString());
      await boseChainObservationRuns.record(request,result);
      return result;
    } finally {running=false;}
  });
  ipcMain.handle("quantum:list-bose-chain-observations", event=>{
    trusted(event);return boseChainObservationRuns.list();
  });
  ipcMain.handle("quantum:get-bose-chain-observations", (event,runId:unknown)=>{
    trusted(event);
    if(typeof runId!=="string")throw new Error("Invalid observation run ID");
    return boseChainObservationRuns.get(runId);
  });
  ipcMain.handle("quantum:bose-chain-photon-proxy-run", async (event,request:unknown)=>{
    trusted(event);
    if(!isBoseChainPhotonProxyRequest(request))throw new Error("Invalid bounded photon proxy request");
    if(running||evolution.isRunning)throw new Error("A calculation is already running");
    running=true;
    try{
      const source=await boseChainTrajectoryRuns.verified(request.trajectoryRunId);
      const result=boseChainPhotonProxy(source.result,source.resultSha256,request,
        `bhp-${randomUUID()}`,new Date().toISOString());
      await boseChainPhotonProxyRuns.record(request,result);
      return result;
    }finally{running=false;}
  });
  ipcMain.handle("quantum:list-bose-chain-photon-proxies",event=>{
    trusted(event);return boseChainPhotonProxyRuns.list();
  });
  ipcMain.handle("quantum:get-bose-chain-photon-proxy",(event,runId:unknown)=>{
    trusted(event);
    if(typeof runId!=="string")throw new Error("Invalid photon proxy run ID");
    return boseChainPhotonProxyRuns.get(runId);
  });
  ipcMain.handle("quantum:bose-chain-image-run",async(event,request:unknown)=>{
    trusted(event);
    if(!isBoseChainImageRequest(request))throw new Error("Invalid bounded chain image request");
    if(running||evolution.isRunning)throw new Error("A calculation is already running");
    running=true;
    try{
      const source=await boseChainTrajectoryRuns.verified(request.trajectoryRunId);
      const result=boseChainImage(source.result,source.resultSha256,request,
        `bhi-${randomUUID()}`,new Date().toISOString());
      await boseChainImageRuns.record(request,result);
      return result;
    }finally{running=false;}
  });
  ipcMain.handle("quantum:list-bose-chain-images",event=>{
    trusted(event);return boseChainImageRuns.list();
  });
  ipcMain.handle("quantum:get-bose-chain-image",(event,runId:unknown)=>{
    trusted(event);
    if(typeof runId!=="string")throw new Error("Invalid chain image run ID");
    return boseChainImageRuns.get(runId);
  });
  ipcMain.handle("quantum:list-companion-chapters", event => {
    trusted(event); return listCompanionChapters(companionRoot);
  });
  ipcMain.handle("quantum:open-companion-chapter", async (event, id: unknown) => {
    trusted(event);
    if (typeof id !== "string") throw new Error("Invalid Companion chapter ID");
    const path = await verifiedCompanionPath(companionRoot,id);
    const parent = BrowserWindow.fromWebContents(event.sender);
    if (!parent || parent.isDestroyed()) throw new Error("Companion reader parent is unavailable");
    const url = pathToFileURL(path).href;
    const reader = new BrowserWindow({ parent, width: 1050, height: 850, minWidth: 700, minHeight: 550,
      show: false, autoHideMenuBar: true, backgroundColor: "#10151d",
      webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true } });
    reader.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    reader.webContents.on("will-navigate", (navigation, destination) => {
      if (destination !== url) navigation.preventDefault();
    });
    reader.on("closed", () => { if (!parent.isDestroyed()) parent.focus(); });
    try {
      await reader.loadURL(url);
      await verifiedCompanionPath(companionRoot,id);
      reader.setTitle(`Rb87 Companion · Chapter ${id.slice(5).toUpperCase()}`);
      reader.show();
    } catch (error) {
      if (!reader.isDestroyed()) reader.destroy();
      throw error;
    }
  });
  const checkedDimerScene = async (runId: unknown, stateIndex: unknown, expectedHash?: unknown) => {
    if (typeof runId !== "string" || !Number.isInteger(stateIndex) ||
        (stateIndex as number) < 0 || (stateIndex as number) > 8)
      throw new Error("Invalid dimer scene selection");
    if (expectedHash !== undefined && (typeof expectedHash !== "string" || !/^[a-f0-9]{64}$/.test(expectedHash)))
      throw new Error("Invalid expected dimer source hash");
    const payload = await boseHubbardRuns.scene(runId, stateIndex as number);
    if (expectedHash !== undefined && payload.scene.provenance.resultSha256 !== expectedHash)
      throw new Error("Dimer source changed after scene preview");
    return payload;
  };
  ipcMain.handle("quantum:bose-hubbard-scene", (event, runId: unknown, stateIndex: unknown) => {
    trusted(event); return checkedDimerScene(runId, stateIndex);
  });
  ipcMain.handle("quantum:export-bose-hubbard-scene", async (event, runId: unknown, stateIndex: unknown, expectedHash: unknown) => {
    trusted(event);
    if (typeof expectedHash !== "string") throw new Error("Expected dimer source hash is required");
    const preview = await checkedDimerScene(runId, stateIndex, expectedHash);
    const selection = await dialog.showOpenDialog({ title: "Choose parent folder for a verified dimer scene", properties: ["openDirectory"] });
    if (selection.canceled || !selection.filePaths[0]) return null;
    const payload = await checkedDimerScene(runId, stateIndex, preview.scene.provenance.resultSha256);
    return writeSceneBundle(payload, selection.filePaths[0]);
  });
  ipcMain.handle("quantum:open-bose-hubbard-in-math3d", async (event, runId: unknown, stateIndex: unknown, expectedHash: unknown) => {
    trusted(event);
    if (typeof expectedHash !== "string") throw new Error("Expected dimer source hash is required");
    const preview = await checkedDimerScene(runId, stateIndex, expectedHash);
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed()) throw new Error("Scene window is unavailable");
    const target = await chooseMath3DTarget(win);
    if (!target) return null;
    const payload = await checkedDimerScene(runId, stateIndex, preview.scene.provenance.resultSha256);
    const parent = join(app.getPath("userData"), "math3d-handoffs", randomUUID());
    await mkdir(parent, { recursive: true });
    const directory = await writeSceneBundle(payload, parent);
    const reopened = await readSceneBundle(directory);
    if (reopened.scene.provenance.resultSha256 !== preview.scene.provenance.resultSha256)
      throw new Error("Dimer handoff source changed");
    await checkedDimerScene(runId, stateIndex, preview.scene.provenance.resultSha256);
    await launchMath3D(target, directory);
    return directory;
  });
  const checkedChainScene = async (runId: unknown, stateIndex: unknown, expectedHash?: unknown) => {
    if (typeof runId !== "string" || !Number.isInteger(stateIndex) ||
        (stateIndex as number) < 0 || (stateIndex as number) > 7)
      throw new Error("Invalid chain scene selection");
    if (expectedHash !== undefined && (typeof expectedHash !== "string" || !/^[a-f0-9]{64}$/.test(expectedHash)))
      throw new Error("Invalid expected chain source hash");
    const payload = await boseChainRuns.scene(runId, stateIndex as number);
    if (expectedHash !== undefined && payload.scene.provenance.resultSha256 !== expectedHash)
      throw new Error("Chain source changed after scene preview");
    return payload;
  };
  ipcMain.handle("quantum:bose-chain-scene", (event, runId: unknown, stateIndex: unknown) => {
    trusted(event); return checkedChainScene(runId, stateIndex);
  });
  ipcMain.handle("quantum:export-bose-chain-scene", async (event, runId: unknown, stateIndex: unknown, expectedHash: unknown) => {
    trusted(event);
    if (typeof expectedHash !== "string") throw new Error("Expected chain source hash is required");
    const preview = await checkedChainScene(runId, stateIndex, expectedHash);
    const selection = await dialog.showOpenDialog({ title: "Choose parent folder for a verified chain scene", properties: ["openDirectory"] });
    if (selection.canceled || !selection.filePaths[0]) return null;
    const payload = await checkedChainScene(runId, stateIndex, preview.scene.provenance.resultSha256);
    return writeSceneBundle(payload, selection.filePaths[0]);
  });
  ipcMain.handle("quantum:open-bose-chain-in-math3d", async (event, runId: unknown, stateIndex: unknown, expectedHash: unknown) => {
    trusted(event);
    if (typeof expectedHash !== "string") throw new Error("Expected chain source hash is required");
    const preview = await checkedChainScene(runId, stateIndex, expectedHash);
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed()) throw new Error("Scene window is unavailable");
    const target = await chooseMath3DTarget(win);
    if (!target) return null;
    const payload = await checkedChainScene(runId, stateIndex, preview.scene.provenance.resultSha256);
    const parent = join(app.getPath("userData"), "math3d-handoffs", randomUUID());
    await mkdir(parent, { recursive: true });
    const directory = await writeSceneBundle(payload, parent);
    const reopened = await readSceneBundle(directory);
    if (reopened.scene.provenance.resultSha256 !== preview.scene.provenance.resultSha256)
      throw new Error("Chain handoff source changed");
    await checkedChainScene(runId, stateIndex, preview.scene.provenance.resultSha256);
    await launchMath3D(target, directory);
    return directory;
  });
  const checkedSpatialWellScene = async (runId: unknown, sampleIndex: unknown, expectedHash?: unknown) => {
    if (typeof runId !== "string" || !Number.isInteger(sampleIndex) || (sampleIndex as number) < 0 || (sampleIndex as number) > 8)
      throw new Error("Invalid spatial double-well scene selection");
    if (expectedHash !== undefined && (typeof expectedHash !== "string" || !/^[a-f0-9]{64}$/.test(expectedHash)))
      throw new Error("Invalid expected spatial double-well source hash");
    const payload = await spatialDoubleWellRuns.scene(runId, sampleIndex as number);
    if (expectedHash !== undefined && payload.scene.provenance.resultSha256 !== expectedHash)
      throw new Error("Spatial double-well source changed after scene preview");
    return payload;
  };
  ipcMain.handle("quantum:spatial-double-well-scene", (event, runId: unknown, sampleIndex: unknown) => {
    trusted(event); return checkedSpatialWellScene(runId, sampleIndex);
  });
  ipcMain.handle("quantum:export-spatial-double-well-scene", async (event, runId: unknown, sampleIndex: unknown, expectedHash: unknown) => {
    trusted(event);
    if (typeof expectedHash !== "string") throw new Error("Expected spatial double-well source hash is required");
    const preview = await checkedSpatialWellScene(runId, sampleIndex, expectedHash);
    const selection = await dialog.showOpenDialog({ title: "Choose parent folder for a verified spatial double-well frame", properties: ["openDirectory"] });
    if (selection.canceled || !selection.filePaths[0]) return null;
    const payload = await checkedSpatialWellScene(runId, sampleIndex, preview.scene.provenance.resultSha256);
    return writeSceneBundle(payload, selection.filePaths[0]);
  });
  ipcMain.handle("quantum:open-spatial-double-well-in-math3d", async (event, runId: unknown, sampleIndex: unknown, expectedHash: unknown) => {
    trusted(event);
    if (typeof expectedHash !== "string") throw new Error("Expected spatial double-well source hash is required");
    const preview = await checkedSpatialWellScene(runId, sampleIndex, expectedHash);
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed()) throw new Error("Scene window is unavailable");
    const target = await chooseMath3DTarget(win);
    if (!target) return null;
    const payload = await checkedSpatialWellScene(runId, sampleIndex, preview.scene.provenance.resultSha256);
    const parent = join(app.getPath("userData"), "math3d-handoffs", randomUUID());
    await mkdir(parent, { recursive: true });
    const directory = await writeSceneBundle(payload, parent);
    const reopened = await readSceneBundle(directory);
    if (reopened.scene.provenance.resultSha256 !== preview.scene.provenance.resultSha256)
      throw new Error("Spatial double-well handoff source changed");
    await checkedSpatialWellScene(runId, sampleIndex, preview.scene.provenance.resultSha256);
    await launchMath3D(target, directory);
    return directory;
  });
  const openSpatialPlayback = async (event: IpcMainInvokeEvent, runId: unknown,
    expectedHash: unknown, barrierIndex?: unknown) => {
    trusted(event);
    if (typeof runId !== "string" || typeof expectedHash !== "string" ||
        !/^[a-f0-9]{64}$/.test(expectedHash) ||
        (barrierIndex !== undefined && (!Number.isInteger(barrierIndex) ||
          (barrierIndex as number) < 0 || (barrierIndex as number) > 3)))
      throw new Error("Invalid spatial playback selection or expected source hash");
    const make = () => barrierIndex === undefined ? spatialWellDynamicsRuns.playback(runId) :
      spatialWellBarrierRuns.playback(runId, barrierIndex as number);
    const preview = await make();
    if (preview.scene.provenance.resultSha256 !== expectedHash)
      throw new Error("Spatial playback source changed after preview");
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed()) throw new Error("Scene window is unavailable");
    const target = await chooseMath3DTarget(win);
    if (!target) return null;
    const payload = await make();
    if (payload.scene.provenance.resultSha256 !== expectedHash)
      throw new Error("Spatial playback source changed before handoff");
    const parent = join(app.getPath("userData"), "math3d-handoffs", randomUUID());
    await mkdir(parent, { recursive: true });
    const directory = await writeSceneBundle(payload, parent);
    const reopened = await readSceneBundle(directory);
    if (reopened.scene.provenance.resultSha256 !== expectedHash)
      throw new Error("Spatial playback handoff source changed");
    const final = await make();
    if (final.scene.provenance.resultSha256 !== expectedHash)
      throw new Error("Spatial playback source changed after handoff");
    await launchMath3D(target, directory);
    return directory;
  };
  ipcMain.handle("quantum:open-spatial-well-barrier-playback-in-math3d",
    (event, runId: unknown, barrierIndex: unknown, expectedHash: unknown) =>
      openSpatialPlayback(event, runId, expectedHash, barrierIndex));
  ipcMain.handle("quantum:open-spatial-well-dynamics-playback-in-math3d",
    (event, runId: unknown, expectedHash: unknown) => openSpatialPlayback(event, runId, expectedHash));
  ipcMain.handle("quantum:open-spatial-well-sweep-playback-in-math3d",
    async (event, runId: unknown, rateIndex: unknown, expectedHash: unknown) => {
      trusted(event);
      if (typeof runId !== "string" || !Number.isInteger(rateIndex) ||
          (rateIndex as number) < 0 || (rateIndex as number) > 2 ||
          typeof expectedHash !== "string" || !/^[a-f0-9]{64}$/.test(expectedHash))
        throw new Error("Invalid sweep playback selection or expected source hash");
      const make = () => spatialWellSweepRuns.playback(runId, rateIndex as number);
      const preview = await make();
      if (preview.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Sweep source changed after preview");
      const win = BrowserWindow.fromWebContents(event.sender);
      if (!win || win.isDestroyed()) throw new Error("Scene window is unavailable");
      const target = await chooseMath3DTarget(win);
      if (!target) return null;
      const payload = await make();
      if (payload.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Sweep source changed before handoff");
      const parent = join(app.getPath("userData"), "math3d-handoffs", randomUUID());
      await mkdir(parent, { recursive: true });
      const directory = await writeSceneBundle(payload, parent);
      const reopened = await readSceneBundle(directory);
      if (reopened.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Sweep handoff source changed");
      const final = await make();
      if (final.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Sweep source changed after handoff");
      await launchMath3D(target, directory);
      return directory;
    });
  ipcMain.handle("quantum:open-spatial-well-interference-playback-in-math3d",
    async (event, runId: unknown, holdIndex: unknown, expectedHash: unknown) => {
      trusted(event);
      if (typeof runId !== "string" || !Number.isInteger(holdIndex) ||
          (holdIndex as number) < 0 || (holdIndex as number) > 8 ||
          typeof expectedHash !== "string" || !/^[a-f0-9]{64}$/.test(expectedHash))
        throw new Error("Invalid round-trip playback selection or expected source hash");
      const make = () => spatialWellInterferenceRuns.playback(runId, holdIndex as number);
      const preview = await make();
      if (preview.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Round-trip source changed after preview");
      const win = BrowserWindow.fromWebContents(event.sender);
      if (!win || win.isDestroyed()) throw new Error("Scene window is unavailable");
      const target = await chooseMath3DTarget(win);
      if (!target) return null;
      const payload = await make();
      if (payload.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Round-trip source changed before handoff");
      const parent = join(app.getPath("userData"), "math3d-handoffs", randomUUID());
      await mkdir(parent, { recursive: true });
      const directory = await writeSceneBundle(payload, parent);
      const reopened = await readSceneBundle(directory);
      if (reopened.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Round-trip handoff source changed");
      const final = await make();
      if (final.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Round-trip source changed after handoff");
      await launchMath3D(target, directory);
      return directory;
    });
  ipcMain.handle("quantum:open-spatial-well-interference-map-cell-in-math3d",
    async (event, runId: unknown, rateIndex: unknown, holdIndex: unknown, expectedHash: unknown) => {
      trusted(event);
      if (typeof runId !== "string" || !Number.isInteger(rateIndex) ||
          (rateIndex as number) < 0 || (rateIndex as number) > 2 ||
          !Number.isInteger(holdIndex) || (holdIndex as number) < 0 || (holdIndex as number) > 8 ||
          typeof expectedHash !== "string" || !/^[a-f0-9]{64}$/.test(expectedHash))
        throw new Error("Invalid rate–hold cell or expected source hash");
      const make = () => spatialWellInterferenceMapRuns.playback(runId,
        rateIndex as number, holdIndex as number);
      const preview = await make();
      if (preview.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Rate–hold map changed after preview");
      const win = BrowserWindow.fromWebContents(event.sender);
      if (!win || win.isDestroyed()) throw new Error("Scene window is unavailable");
      const target = await chooseMath3DTarget(win);
      if (!target) return null;
      const payload = await make();
      if (payload.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Rate–hold map changed before handoff");
      const parent = join(app.getPath("userData"), "math3d-handoffs", randomUUID());
      await mkdir(parent, { recursive: true });
      const directory = await writeSceneBundle(payload, parent);
      const reopened = await readSceneBundle(directory);
      if (reopened.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Rate–hold handoff source changed");
      const final = await make();
      if (final.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Rate–hold map changed after handoff");
      await launchMath3D(target, directory);
      return directory;
    });
  ipcMain.handle("quantum:open-spatial-well-multilevel-in-math3d",
    async (event, runId: unknown, rateIndex: unknown, expectedHash: unknown) => {
      trusted(event);
      if (typeof runId !== "string" || !Number.isInteger(rateIndex) ||
          (rateIndex as number) < 0 || (rateIndex as number) > 2 ||
          typeof expectedHash !== "string" || !/^[a-f0-9]{64}$/.test(expectedHash))
        throw new Error("Invalid multilevel playback source");
      const make = () => spatialWellMultilevelRuns.playback(runId, rateIndex as number);
      const preview = await make();
      if (preview.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Multilevel result changed after preview");
      const win = BrowserWindow.fromWebContents(event.sender);
      if (!win || win.isDestroyed()) throw new Error("Scene window is unavailable");
      const target = await chooseMath3DTarget(win);
      if (!target) return null;
      const payload = await make();
      if (payload.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Multilevel result changed before handoff");
      const parent = join(app.getPath("userData"), "math3d-handoffs", randomUUID());
      await mkdir(parent, { recursive: true });
      const directory = await writeSceneBundle(payload, parent);
      const reopened = await readSceneBundle(directory);
      if (reopened.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Multilevel handoff source changed");
      const final = await make();
      if (final.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Multilevel result changed after handoff");
      await launchMath3D(target, directory);
      return directory;
    });
  ipcMain.handle("quantum:open-spatial-well-moving-basis-in-math3d",
    async (event, runId: unknown, rateIndex: unknown, expectedHash: unknown) => {
      trusted(event);
      if (typeof runId !== "string" || !Number.isInteger(rateIndex) ||
          (rateIndex as number) < 0 || (rateIndex as number) > 2 ||
          typeof expectedHash !== "string" || !/^[a-f0-9]{64}$/.test(expectedHash))
        throw new Error("Invalid moving-basis playback source");
      const make = () => spatialWellMovingBasisRuns.playback(runId, rateIndex as number);
      const preview = await make();
      if (preview.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Moving-basis result changed after preview");
      const win = BrowserWindow.fromWebContents(event.sender);
      if (!win || win.isDestroyed()) throw new Error("Scene window is unavailable");
      const target = await chooseMath3DTarget(win);
      if (!target) return null;
      const payload = await make();
      if (payload.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Moving-basis result changed before handoff");
      const parent = join(app.getPath("userData"), "math3d-handoffs", randomUUID());
      await mkdir(parent, { recursive: true });
      const directory = await writeSceneBundle(payload, parent);
      const reopened = await readSceneBundle(directory);
      if (reopened.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Moving-basis handoff source changed");
      const final = await make();
      if (final.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Moving-basis result changed after handoff");
      await launchMath3D(target, directory);
      return directory;
    });
  ipcMain.handle("quantum:open-spatial-well-pathways-in-math3d",
    async (event, runId: unknown, rateIndex: unknown, expectedHash: unknown) => {
      trusted(event);
      if (typeof runId !== "string" || !Number.isInteger(rateIndex) ||
          (rateIndex as number) < 0 || (rateIndex as number) > 2 ||
          typeof expectedHash !== "string" || !/^[a-f0-9]{64}$/.test(expectedHash))
        throw new Error("Invalid pathway playback source");
      const make = () => spatialWellPathwaysRuns.playback(runId, rateIndex as number);
      const preview = await make();
      if (preview.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Pathway result changed after preview");
      const win = BrowserWindow.fromWebContents(event.sender);
      if (!win || win.isDestroyed()) throw new Error("Scene window is unavailable");
      const target = await chooseMath3DTarget(win);
      if (!target) return null;
      const payload = await make();
      if (payload.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Pathway result changed before handoff");
      const parent = join(app.getPath("userData"), "math3d-handoffs", randomUUID());
      await mkdir(parent, { recursive: true });
      const directory = await writeSceneBundle(payload, parent);
      const reopened = await readSceneBundle(directory);
      if (reopened.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Pathway handoff source changed");
      const final = await make();
      if (final.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Pathway result changed after handoff");
      await launchMath3D(target, directory);
      return directory;
    });
  ipcMain.handle("quantum:open-spatial-well-validity-atlas-in-math3d",
    async (event, runId: unknown, barrierIndex: unknown, rateIndex: unknown, expectedHash: unknown) => {
      trusted(event);
      if (typeof runId !== "string" || !Number.isInteger(barrierIndex) ||
          (barrierIndex as number) < 0 || (barrierIndex as number) > 3 ||
          !Number.isInteger(rateIndex) || (rateIndex as number) < 0 || (rateIndex as number) > 2 ||
          typeof expectedHash !== "string" || !/^[a-f0-9]{64}$/.test(expectedHash))
        throw new Error("Invalid validity atlas playback source");
      const make = () => spatialWellValidityAtlasRuns.playback(runId, barrierIndex as number, rateIndex as number);
      const preview = await make();
      if (preview.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Validity atlas result changed after preview");
      const win = BrowserWindow.fromWebContents(event.sender);
      if (!win || win.isDestroyed()) throw new Error("Scene window is unavailable");
      const target = await chooseMath3DTarget(win);
      if (!target) return null;
      const payload = await make();
      if (payload.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Validity atlas result changed before handoff");
      const parent = join(app.getPath("userData"), "math3d-handoffs", randomUUID());
      await mkdir(parent, { recursive: true });
      const directory = await writeSceneBundle(payload, parent);
      const reopened = await readSceneBundle(directory);
      if (reopened.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Validity atlas handoff source changed");
      const final = await make();
      if (final.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Validity atlas result changed after handoff");
      await launchMath3D(target, directory);
      return directory;
    });
  ipcMain.handle("quantum:open-spatial-well-shaped-crossings-in-math3d",
    async (event, runId: unknown, shapeIndex: unknown, rateIndex: unknown, expectedHash: unknown) => {
      trusted(event);
      if (typeof runId !== "string" || !Number.isInteger(shapeIndex) ||
          (shapeIndex as number) < 0 || (shapeIndex as number) > 2 ||
          !Number.isInteger(rateIndex) || (rateIndex as number) < 0 || (rateIndex as number) > 2 ||
          typeof expectedHash !== "string" || !/^[a-f0-9]{64}$/.test(expectedHash))
        throw new Error("Invalid shaped crossing playback source");
      const make = () => spatialWellShapedCrossingsRuns.playback(runId, shapeIndex as number, rateIndex as number);
      const preview = await make();
      if (preview.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Shaped crossing result changed after preview");
      const win = BrowserWindow.fromWebContents(event.sender);
      if (!win || win.isDestroyed()) throw new Error("Scene window is unavailable");
      const target = await chooseMath3DTarget(win);
      if (!target) return null;
      const payload = await make();
      if (payload.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Shaped crossing result changed before handoff");
      const parent = join(app.getPath("userData"), "math3d-handoffs", randomUUID());
      await mkdir(parent, { recursive: true });
      const directory = await writeSceneBundle(payload, parent);
      const reopened = await readSceneBundle(directory);
      if (reopened.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Shaped crossing handoff source changed");
      const final = await make();
      if (final.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Shaped crossing result changed after handoff");
      await launchMath3D(target, directory);
      return directory;
    });
  ipcMain.handle("quantum:open-spatial-well-pulse-search-in-math3d",
    async (event, runId: unknown, expectedHash: unknown) => {
      trusted(event);
      if (typeof runId !== "string" || typeof expectedHash !== "string" ||
          !/^[a-f0-9]{64}$/.test(expectedHash))
        throw new Error("Invalid pulse search playback source");
      const make = () => spatialWellPulseSearchRuns.playback(runId);
      const preview = await make();
      if (preview.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Pulse search result changed after preview");
      const win = BrowserWindow.fromWebContents(event.sender);
      if (!win || win.isDestroyed()) throw new Error("Scene window is unavailable");
      const target = await chooseMath3DTarget(win);
      if (!target) return null;
      const payload = await make();
      if (payload.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Pulse search result changed before handoff");
      const parent = join(app.getPath("userData"), "math3d-handoffs", randomUUID());
      await mkdir(parent, { recursive: true });
      const directory = await writeSceneBundle(payload, parent);
      const reopened = await readSceneBundle(directory);
      if (reopened.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Pulse search handoff source changed");
      const final = await make();
      if (final.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Pulse search result changed after handoff");
      await launchMath3D(target, directory);
      return directory;
    });
  ipcMain.handle("quantum:open-spatial-well-pulse-robustness-in-math3d",
    async (event, runId: unknown, cellIndex: unknown, expectedHash: unknown, mode: unknown = "single") => {
      trusted(event);
      if (typeof runId !== "string" || !Number.isInteger(cellIndex) ||
          (cellIndex as number) < 0 || (cellIndex as number) > 8 ||
          typeof expectedHash !== "string" || !/^[a-f0-9]{64}$/.test(expectedHash) ||
          (mode !== "single" && mode !== "paired"))
        throw new Error("Invalid pulse robustness playback source");
      const make = () => mode === "paired" ? spatialWellPulseRobustnessRuns.pairedPlayback(runId, cellIndex as number) :
        spatialWellPulseRobustnessRuns.playback(runId, cellIndex as number);
      const preview = await make();
      if (preview.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Pulse robustness result changed after preview");
      const win = BrowserWindow.fromWebContents(event.sender);
      if (!win || win.isDestroyed()) throw new Error("Scene window is unavailable");
      const target = await chooseMath3DTarget(win);
      if (!target) return null;
      const payload = await make();
      if (payload.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Pulse robustness result changed before handoff");
      const parent = join(app.getPath("userData"), "math3d-handoffs", randomUUID());
      await mkdir(parent, { recursive: true });
      const directory = await writeSceneBundle(payload, parent);
      const reopened = await readSceneBundle(directory);
      if (reopened.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Pulse robustness handoff source changed");
      const final = await make();
      if (final.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Pulse robustness result changed after handoff");
      await launchMath3D(target, directory);
      return directory;
    });
  ipcMain.handle("quantum:open-spatial-well-asymmetric-return-in-math3d",
    async (event, runId: unknown, detailedIndex: unknown, expectedHash: unknown) => {
      trusted(event);
      if (typeof runId !== "string" || !Number.isInteger(detailedIndex) ||
          (detailedIndex as number) < 0 || (detailedIndex as number) > 2 ||
          typeof expectedHash !== "string" || !/^[a-f0-9]{64}$/.test(expectedHash))
        throw new Error("Invalid asymmetric return playback source");
      const make = () => spatialWellAsymmetricReturnRuns.playback(runId, detailedIndex as number);
      const preview = await make();
      if (preview.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Asymmetric return result changed after preview");
      const win = BrowserWindow.fromWebContents(event.sender);
      if (!win || win.isDestroyed()) throw new Error("Scene window is unavailable");
      const target = await chooseMath3DTarget(win);
      if (!target) return null;
      const payload = await make();
      if (payload.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Asymmetric return result changed before handoff");
      const parent = join(app.getPath("userData"), "math3d-handoffs", randomUUID());
      await mkdir(parent, { recursive: true });
      const directory = await writeSceneBundle(payload, parent);
      const reopened = await readSceneBundle(directory);
      if (reopened.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Asymmetric return handoff source changed");
      const final = await make();
      if (final.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Asymmetric return result changed after handoff");
      await launchMath3D(target, directory);
      return directory;
    });
  ipcMain.handle("quantum:open-spatial-well-hold-detuning-in-math3d",
    async (event, runId: unknown, detailedIndex: unknown, expectedHash: unknown) => {
      trusted(event);
      if (typeof runId !== "string" || !Number.isInteger(detailedIndex) ||
          (detailedIndex as number) < 0 || (detailedIndex as number) > 2 ||
          typeof expectedHash !== "string" || !/^[a-f0-9]{64}$/.test(expectedHash))
        throw new Error("Invalid hold-detuning playback source");
      const make = () => spatialWellHoldDetuningRuns.playback(runId, detailedIndex as number);
      const preview = await make();
      if (preview.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Hold-detuning result changed after preview");
      const win = BrowserWindow.fromWebContents(event.sender);
      if (!win || win.isDestroyed()) throw new Error("Scene window is unavailable");
      const target = await chooseMath3DTarget(win);
      if (!target) return null;
      const payload = await make();
      if (payload.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Hold-detuning result changed before handoff");
      const parent = join(app.getPath("userData"), "math3d-handoffs", randomUUID());
      await mkdir(parent, { recursive: true });
      const directory = await writeSceneBundle(payload, parent);
      const reopened = await readSceneBundle(directory);
      if (reopened.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Hold-detuning handoff source changed");
      const final = await make();
      if (final.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Hold-detuning result changed after handoff");
      await launchMath3D(target, directory);
      return directory;
    });
  ipcMain.handle("quantum:open-spatial-well-control-atlas-in-math3d",
    async (event, runId: unknown, candidateIndex: unknown, expectedHash: unknown) => {
      trusted(event);
      if (typeof runId !== "string" || !Number.isInteger(candidateIndex) ||
          (candidateIndex as number) < 0 || (candidateIndex as number) >= 243 ||
          typeof expectedHash !== "string" || !/^[a-f0-9]{64}$/.test(expectedHash))
        throw new Error("Invalid control-atlas playback source");
      const make = () => spatialWellControlAtlasRuns.playback(runId, candidateIndex as number);
      const preview = await make();
      if (preview.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Control-atlas result changed after preview");
      const win = BrowserWindow.fromWebContents(event.sender);
      if (!win || win.isDestroyed()) throw new Error("Scene window is unavailable");
      const target = await chooseMath3DTarget(win);
      if (!target) return null;
      const payload = await make();
      if (payload.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Control-atlas result changed before handoff");
      const parent = join(app.getPath("userData"), "math3d-handoffs", randomUUID());
      await mkdir(parent, { recursive: true });
      const directory = await writeSceneBundle(payload, parent);
      const reopened = await readSceneBundle(directory);
      if (reopened.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Control-atlas handoff source changed");
      const final = await make();
      if (final.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Control-atlas result changed after handoff");
      await launchMath3D(target, directory);
      return directory;
    });
  ipcMain.handle("quantum:open-spatial-well-shortlist-robustness-in-math3d",
    async (event, runId: unknown, shortlistIndex: unknown, expectedHash: unknown) => {
      trusted(event);
      if (typeof runId !== "string" || !Number.isInteger(shortlistIndex) ||
          (shortlistIndex as number) < 0 || (shortlistIndex as number) >= 6 ||
          typeof expectedHash !== "string" || !/^[a-f0-9]{64}$/.test(expectedHash))
        throw new Error("Invalid shortlist robustness playback source");
      const make = () => spatialWellShortlistRobustnessRuns.playback(runId, shortlistIndex as number);
      const preview = await make();
      if (preview.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Shortlist robustness result changed after preview");
      const win = BrowserWindow.fromWebContents(event.sender);
      if (!win || win.isDestroyed()) throw new Error("Scene window is unavailable");
      const target = await chooseMath3DTarget(win);
      if (!target) return null;
      const payload = await make();
      if (payload.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Shortlist robustness result changed before handoff");
      const parent = join(app.getPath("userData"), "math3d-handoffs", randomUUID());
      await mkdir(parent, { recursive: true });
      const directory = await writeSceneBundle(payload, parent);
      const reopened = await readSceneBundle(directory);
      if (reopened.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Shortlist robustness handoff source changed");
      const final = await make();
      if (final.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Shortlist robustness result changed after handoff");
      await launchMath3D(target, directory);
      return directory;
    });
  const checkedFringePlayback = async (runId: unknown, expectedHash: unknown, pathIndex: unknown) => {
    if (typeof runId !== "string" || typeof expectedHash !== "string" ||
        !/^[a-f0-9]{64}$/.test(expectedHash) || !Number.isInteger(pathIndex) ||
        (pathIndex as number) < 0 || (pathIndex as number) > 2)
      throw new Error("Invalid finalist fringe playback source");
    const payload = await spatialWellFinalistFringesRuns.playback(runId, pathIndex as number);
    if (payload.scene.provenance.resultSha256 !== expectedHash)
      throw new Error("Finalist fringe playback source changed");
    return payload;
  };
  ipcMain.handle("quantum:export-spatial-well-fringe-playback",
    async (event, runId: unknown, expectedHash: unknown, pathIndex: unknown) => {
      trusted(event);
      const preview = await checkedFringePlayback(runId, expectedHash, pathIndex);
      const choice = await dialog.showOpenDialog({ title: "Choose parent folder for verified Chapter 51 fringe playback",
        properties: ["openDirectory"] });
      if (choice.canceled || !choice.filePaths[0]) return null;
      const payload = await checkedFringePlayback(runId, expectedHash, pathIndex);
      const directory = await writeSceneBundle(payload, choice.filePaths[0]);
      const reopened = await readSceneBundle(directory);
      if (reopened.scene.provenance.resultSha256 !== preview.scene.provenance.resultSha256)
        throw new Error("Finalist fringe export source changed");
      return directory;
    });
  ipcMain.handle("quantum:open-spatial-well-fringe-playback-in-math3d",
    async (event, runId: unknown, expectedHash: unknown, pathIndex: unknown) => {
      trusted(event);
      await checkedFringePlayback(runId, expectedHash, pathIndex);
      const win = BrowserWindow.fromWebContents(event.sender);
      if (!win || win.isDestroyed()) throw new Error("Scene window is unavailable");
      const target = await chooseMath3DTarget(win);
      if (!target) return null;
      const payload = await checkedFringePlayback(runId, expectedHash, pathIndex);
      const parent = join(app.getPath("userData"), "math3d-handoffs", randomUUID());
      await mkdir(parent, { recursive: true });
      const directory = await writeSceneBundle(payload, parent);
      const reopened = await readSceneBundle(directory);
      if (reopened.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Finalist fringe handoff source changed");
      await checkedFringePlayback(runId, expectedHash, pathIndex);
      await launchMath3D(target, directory);
      return directory;
    });
  const checkedRobustComparison = async (runId: unknown, expectedHash: unknown) => {
    if (typeof runId !== "string" || typeof expectedHash !== "string" ||
        !/^[a-f0-9]{64}$/.test(expectedHash)) throw new Error("Invalid robust comparison source");
    const payload = await spatialWellRobustSelectionRuns.playback(runId);
    if (payload.scene.provenance.resultSha256 !== expectedHash)
      throw new Error("Robust comparison source changed");
    return payload;
  };
  ipcMain.handle("quantum:export-spatial-well-robust-comparison",
    async (event, runId: unknown, expectedHash: unknown) => {
      trusted(event);
      const preview = await checkedRobustComparison(runId, expectedHash);
      const choice = await dialog.showOpenDialog({ title: "Choose parent folder for a verified Chapter 51 comparison",
        properties: ["openDirectory"] });
      if (choice.canceled || !choice.filePaths[0]) return null;
      const payload = await checkedRobustComparison(runId, expectedHash);
      const directory = await writeSceneBundle(payload, choice.filePaths[0]);
      const reopened = await readSceneBundle(directory);
      if (reopened.scene.provenance.resultSha256 !== preview.scene.provenance.resultSha256)
        throw new Error("Robust comparison export source changed");
      return directory;
    });
  ipcMain.handle("quantum:open-spatial-well-robust-comparison-in-math3d",
    async (event, runId: unknown, expectedHash: unknown) => {
      trusted(event);
      await checkedRobustComparison(runId, expectedHash);
      const win = BrowserWindow.fromWebContents(event.sender);
      if (!win || win.isDestroyed()) throw new Error("Scene window is unavailable");
      const target = await chooseMath3DTarget(win);
      if (!target) return null;
      const payload = await checkedRobustComparison(runId, expectedHash);
      const parent = join(app.getPath("userData"), "math3d-handoffs", randomUUID());
      await mkdir(parent, { recursive: true });
      const directory = await writeSceneBundle(payload, parent);
      const reopened = await readSceneBundle(directory);
      if (reopened.scene.provenance.resultSha256 !== expectedHash)
        throw new Error("Robust comparison handoff source changed");
      await checkedRobustComparison(runId, expectedHash);
      await launchMath3D(target, directory);
      return directory;
    });
  const checkedChainQuenchScene = async (runId: unknown, sampleIndex: unknown, expectedHash?: unknown) => {
    if (typeof runId !== "string" || !Number.isInteger(sampleIndex) ||
        (sampleIndex as number) < 0 || (sampleIndex as number) > 60)
      throw new Error("Invalid recorded quench sample selection");
    if (expectedHash !== undefined && (typeof expectedHash !== "string" || !/^[a-f0-9]{64}$/.test(expectedHash)))
      throw new Error("Invalid expected quench source hash");
    const payload = await boseChainQuenches.scene(runId, sampleIndex as number);
    if (expectedHash !== undefined && payload.scene.provenance.resultSha256 !== expectedHash)
      throw new Error("Quench source changed after scene preview");
    return payload;
  };
  ipcMain.handle("quantum:bose-chain-quench-scene", (event, runId: unknown, sampleIndex: unknown) => {
    trusted(event); return checkedChainQuenchScene(runId, sampleIndex);
  });
  ipcMain.handle("quantum:export-bose-chain-quench-scene", async (event, runId: unknown, sampleIndex: unknown, expectedHash: unknown) => {
    trusted(event);
    if (typeof expectedHash !== "string") throw new Error("Expected quench result hash is required");
    const preview = await checkedChainQuenchScene(runId, sampleIndex, expectedHash);
    const selection = await dialog.showOpenDialog({ title: "Choose parent folder for a verified quench frame", properties: ["openDirectory"] });
    if (selection.canceled || !selection.filePaths[0]) return null;
    const payload = await checkedChainQuenchScene(runId, sampleIndex, preview.scene.provenance.resultSha256);
    return writeSceneBundle(payload, selection.filePaths[0]);
  });
  ipcMain.handle("quantum:open-bose-chain-quench-in-math3d", async (event, runId: unknown, sampleIndex: unknown, expectedHash: unknown) => {
    trusted(event);
    if (typeof expectedHash !== "string") throw new Error("Expected quench result hash is required");
    const preview = await checkedChainQuenchScene(runId, sampleIndex, expectedHash);
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed()) throw new Error("Scene window is unavailable");
    const target = await chooseMath3DTarget(win);
    if (!target) return null;
    const payload = await checkedChainQuenchScene(runId, sampleIndex, preview.scene.provenance.resultSha256);
    const parent = join(app.getPath("userData"), "math3d-handoffs", randomUUID());
    await mkdir(parent, { recursive: true });
    const directory = await writeSceneBundle(payload, parent);
    const reopened = await readSceneBundle(directory);
    if (reopened.scene.provenance.resultSha256 !== preview.scene.provenance.resultSha256)
      throw new Error("Quench handoff source changed");
    await checkedChainQuenchScene(runId, sampleIndex, preview.scene.provenance.resultSha256);
    await launchMath3D(target, directory);
    return directory;
  });
  const phaseDiagrams = new QwzPhaseDiagramStore(join(app.getPath("userData"), "qwz-phase-diagrams"), runs);
  ipcMain.handle("quantum:build-qwz-phase-diagram", async event => { trusted(event); return phaseDiagrams.build(); });
  ipcMain.handle("quantum:get-qwz-phase-diagram", async (event, id: unknown) => {
    trusted(event); if (typeof id !== "string") throw new Error("Invalid phase study ID"); return phaseDiagrams.get(id);
  });
  ipcMain.handle("quantum:list-qwz-phase-diagrams", async event => { trusted(event); return phaseDiagrams.list(); });
  ipcMain.handle("quantum:open-qwz-phase-point", async (event, id: unknown, mass: unknown, grid: unknown) => {
    trusted(event);
    if (typeof id !== "string" || typeof mass !== "number" || !Number.isFinite(mass) ||
        typeof grid !== "number" || !Number.isInteger(grid)) throw new Error("Invalid phase cell request");
    const map = await phaseDiagrams.get(id), point = map.points.find(item => item.mass === mass && item.grid === grid);
    if (!point) throw new Error("Phase cell has no verified saved run");
    const source = await runs.verifiedSource(point.runId, point.resultSha256);
    if (source.result.operation !== "topology") throw new Error("Phase source is not topology");
    return { point, result: source.result };
  });
  void startLocalIntegrationBus(runs, integrationBusRoot(), join(app.getPath("userData"), "bus-handoffs"))
    .then(bus => { integrationBus = bus; })
    .catch(error => { console.error("Local integration bus unavailable:", error); });
  const spectrumStudies = new SpectrumStudyStore(join(app.getPath("userData"), "spectrum-studies"), runs);
  const isingStudies = new IsingStudyStore(join(app.getPath("userData"), "ising-studies"), runs);
  const fluxStudies = new HofstadterFluxStudyStore(join(app.getPath("userData"), "hofstadter-flux-studies"), runs);
  const edgeStudies = new HofstadterEdgeStudyStore(join(app.getPath("userData"), "hofstadter-edge-studies"), runs);
  const riceMeleStudies = new RiceMeleConvergenceStudyStore(join(app.getPath("userData"), "rice-mele-convergence-studies"), runs);
  const isingStates = new IsingStateStore(join(app.getPath("userData"), "ising-states"), runs);
  const isingQuenches = new IsingQuenchStore(join(app.getPath("userData"),"ising-quenches"),runs);
  const workspaceFile = join(app.getPath("userData"), "workspace.json");
  const evolution = new EvolutionCoordinator(
    worker,
    artifactDir,
    (progress) => {
      try { integrationBus?.publishProgress(progress); } catch { /* Bus notices cannot interrupt a run. */ }
      for (const win of BrowserWindow.getAllWindows())
        win.webContents.send("quantum:progress", progress);
    },
  );
  ipcMain.handle("quantum:evolve", async (event, value: unknown) => {
    trusted(event);
    assertJob(value);
    if (value.operation !== "evolve") throw new Error("Expected evolution job");
    if (running) throw new Error("A spectrum calculation is already running");
    const result = await evolution.run(value);
    await runs.record(value, result);
    return result;
  });
  ipcMain.handle("quantum:cavity", async (event, value: unknown) => {
    trusted(event);
    assertJob(value);
    if (value.operation !== "cavity") throw new Error("Expected cavity job");
    if (running) throw new Error("A spectrum calculation is already running");
    const result = await evolution.run(value);
    await runs.record(value, result);
    return result;
  });
  ipcMain.handle("quantum:oscillator-evolve", async (event, value: unknown) => {
    trusted(event);
    assertJob(value);
    if(value.operation!=="oscillator_evolve")throw new Error("Expected oscillator evolution job");
    if(running)throw new Error("A spectrum calculation is already running");
    const result=await evolution.run(value);
    await runs.record(value,result);
    return result;
  });
  ipcMain.handle("quantum:oscillator-drive", async (event, value: unknown) => {
    trusted(event);
    assertJob(value);
    if(value.operation!=="oscillator_drive")throw new Error("Expected monochromatic oscillator drive");
    if(running)throw new Error("A spectrum calculation is already running");
    const result=await evolution.run(value);
    await runs.record(value,result);
    return result;
  });
  ipcMain.handle("quantum:oscillator-pulse", async (event, value: unknown) => {
    trusted(event);
    assertJob(value);
    if(value.operation!=="oscillator_pulse")throw new Error("Expected Gaussian oscillator pulse");
    if(running)throw new Error("A spectrum calculation is already running");
    const result=await evolution.run(value);
    await runs.record(value,result);
    return result;
  });
  ipcMain.handle("quantum:oscillator-damped", async (event, value: unknown) => {
    trusted(event);
    assertJob(value);
    if(value.operation!=="oscillator_damped")throw new Error("Expected damped oscillator job");
    if(running)throw new Error("A spectrum calculation is already running");
    const result=await evolution.run(value);
    await runs.record(value,result);
    return result;
  });
  ipcMain.handle("quantum:oscillator-parametric", async (event, value: unknown) => {
    trusted(event);
    assertJob(value);
    if(value.operation!=="oscillator_parametric")throw new Error("Expected parametric oscillator job");
    if(running)throw new Error("A spectrum calculation is already running");
    const result=await evolution.run(value);
    await runs.record(value,result);
    return result;
  });
  ipcMain.handle("quantum:orbital", async (event, value: unknown) => {
    trusted(event);
    assertJob(value);
    if (value.operation !== "orbital") throw new Error("Expected orbital job");
    if (running) throw new Error("A spectrum calculation is already running");
    const result = await evolution.run(value);
    await runs.record(value, result);
    return result;
  });
  ipcMain.handle("quantum:lindblad", async (event, value: unknown) => {
    trusted(event);
    assertJob(value);
    if (value.operation !== "lindblad") throw new Error("Expected Lindblad job");
    if (running) throw new Error("A spectrum calculation is already running");
    const result = await evolution.run(value);
    await runs.record(value, result);
    return result;
  });
  ipcMain.handle("quantum:sweep", async (event, value: unknown) => {
    trusted(event);
    assertJob(value);
    if (value.operation !== "sweep") throw new Error("Expected sweep job");
    if (running) throw new Error("A spectrum calculation is already running");
    const result = await evolution.run(value);
    await runs.record(value, result);
    return result;
  });
  ipcMain.handle("quantum:cancel", (event, jobId: unknown) => {
    trusted(event);
    if (typeof jobId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(jobId))
      throw new Error("Invalid job ID");
    return evolution.cancel(jobId);
  });
  ipcMain.handle("quantum:read-data", (event, jobId: unknown) => {
    trusted(event);
    if (typeof jobId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(jobId))
      throw new Error("Invalid job ID");
    return evolution.readData(jobId);
  });
  ipcMain.handle("quantum:qec-repetition", async (event, value: unknown) => {
    trusted(event);
    if (!Array.isArray(value) || value.length < 1 || value.length > 32 ||
        value.some(bit => !Number.isInteger(bit) || bit < -1 || bit > 2))
      throw new Error("Invalid bounded repetition-code schedule");
    if (worker.status.state !== "READY" || !worker.status.capabilities?.engines.native.available)
      throw new Error("Native worker is not ready");
    const result = await worker.request("quantum.qecRepetition", {flips:value}, 10000) as QecRepetitionStudy;
    const canonical=(item:unknown):string=>Array.isArray(item)?`[${item.map(canonical).join(",")}]`:
      item&&typeof item==="object"?`{${Object.entries(item).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([key,val])=>`${JSON.stringify(key)}:${canonical(val)}`).join(",")}}`:
      JSON.stringify(item);
    const {sha256,...record}=result;
    if (!verifyQecRepetitionStudy(value, result) ||
        createHash("sha256").update(canonical(record)).digest("hex")!==sha256)
      throw new Error("Invalid repetition-code worker trace");
    const saved = await qecRuns.save(value, result, worker.status.capabilities.worker.version);
    return { runId: saved.runId, study: saved.result };
  });
  ipcMain.handle("quantum:list-qec-repetition-runs", async event => {
    trusted(event); return qecRuns.list();
  });
  ipcMain.handle("quantum:get-qec-repetition-run", async (event, runId: unknown) => {
    trusted(event); if (typeof runId !== "string") throw new Error("Invalid QEC run ID");
    return qecRuns.get(runId);
  });
  ipcMain.handle("quantum:export-qec-repetition-scene", async (event, runId: unknown) => {
    trusted(event); if (typeof runId !== "string") throw new Error("Invalid QEC run ID");
    const payload = await qecRuns.scene(runId);
    const selection = await dialog.showOpenDialog({ title: "Choose parent folder for a verified QEC scene bundle",
      properties: ["openDirectory"] });
    if (selection.canceled || !selection.filePaths[0]) return null;
    return writeSceneBundle(payload, selection.filePaths[0]);
  });
  ipcMain.handle("quantum:run", async (event, value: unknown) => {
    trusted(event);
    assertJob(value);
    if (value.operation !== "diagonalize")
      throw new Error("Expected spectrum job");
    if (
      worker.status.state !== "READY" ||
      !worker.status.capabilities?.operations.includes("diagonalize") ||
      !worker.status.capabilities.engines[value.engine].available
    )
      throw new Error(`${value.engine} engine is not ready`);
    if (running || evolution.isRunning)
      throw new Error("A calculation is already running");
    running = true;
    try {
      const result = await worker.request("quantum.run", value);
      if (
        !isQuantumResult(result) ||
        result.operation !== "diagonalize" ||
        result.jobId !== value.jobId ||
        result.engine.name !== value.engine ||
        JSON.stringify(result.model) !== JSON.stringify(value.model) ||
        !consistentTwoLevelSpectrum(value, result, true)
      )
        throw new Error("Worker returned an invalid or mismatched result");
      await runs.record(value, result);
      return result;
    } finally {
      running = false;
    }
  });
  ipcMain.handle("quantum:many-body", async (event, value: unknown) => {
    trusted(event);
    assertJob(value);
    if (value.operation !== "many_body") throw new Error("Expected many-body job");
    if (worker.status.state !== "READY" ||
        !worker.status.capabilities?.operations.includes("many_body") ||
        !worker.status.capabilities.engines[value.engine]?.available)
      throw new Error(`${value.engine} many-body engine is not ready`);
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try {
      const result = await worker.request("quantum.run", value, 60000);
      if (!isQuantumResult(result) || result.operation !== "many_body" ||
          result.jobId !== value.jobId || result.engine.name !== value.engine ||
          JSON.stringify(result.model) !== JSON.stringify(value.model))
        throw new Error("Worker returned an invalid or mismatched many-body result");
      await runs.record(value, result);
      return result;
    } finally { running = false; }
  });
  ipcMain.handle("quantum:circuit", async (event, value: unknown) => {
    trusted(event);
    assertJob(value);
    if (value.operation !== "circuit") throw new Error("Expected circuit job");
    if (worker.status.state !== "READY" ||
        !worker.status.capabilities?.operations.includes("circuit") ||
        !worker.status.capabilities.engines[value.engine]?.available)
      throw new Error(`${value.engine} circuit engine is not ready`);
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try {
      const result = await worker.request("quantum.run", value, 60000);
      if (!isQuantumResult(result) || result.operation !== "circuit" ||
          result.jobId !== value.jobId || result.engine.name !== value.engine ||
          JSON.stringify(result.model) !== JSON.stringify(value.model))
        throw new Error("Worker returned an invalid or mismatched circuit result");
      await runs.record(value, result);
      return result;
    } finally { running = false; }
  });
  ipcMain.handle("quantum:oscillator", async (event, value: unknown) => {
    trusted(event);
    assertJob(value);
    if (value.operation !== "oscillator") throw new Error("Expected oscillator job");
    if (worker.status.state !== "READY" || !worker.status.capabilities?.operations.includes("oscillator") ||
        !worker.status.capabilities.engines[value.engine].available) throw new Error(`${value.engine} oscillator engine is not ready`);
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try {
      const result = await worker.request("quantum.run", value);
      if (!isQuantumResult(result) || result.operation !== "oscillator" || !consistentOscillatorResult(value, result))
        throw new Error("Worker returned an invalid or inconsistent oscillator result");
      await runs.record(value, result);
      return result;
    } finally { running = false; }
  });
  ipcMain.handle("quantum:oscillator-anharmonic", async (event, value: unknown) => {
    trusted(event);
    assertJob(value);
    if(value.operation!=="oscillator_anharmonic")throw new Error("Expected anharmonic oscillator job");
    if(worker.status.state!=="READY"||!worker.status.capabilities?.operations.includes("oscillator_anharmonic")||
       !worker.status.capabilities.engines[value.engine].available)throw new Error("Anharmonic oscillator engine is not ready");
    if(running||evolution.isRunning)throw new Error("A calculation is already running");
    running=true;
    try{
      const result=await worker.request("quantum.run",value,60000);
      if(!isQuantumResult(result)||result.operation!=="oscillator_anharmonic"||!consistentAnharmonicResult(value,result))
        throw new Error("Worker returned an inconsistent anharmonic spectrum");
      await runs.record(value,result);
      return result;
    }finally{running=false;}
  });
  ipcMain.handle("quantum:topology", async (event, value: unknown) => {
    trusted(event);
    assertJob(value);
    if (value.operation !== "topology") throw new Error("Expected topology job");
    if (worker.status.state !== "READY" || !worker.status.capabilities?.operations.includes("topology") ||
        !worker.status.capabilities.engines.native.available) throw new Error("Native topology engine is not ready");
    if (running || evolution.isRunning) throw new Error("A calculation is already running");
    running = true;
    try {
      const result = await worker.request("quantum.run", value, 60000);
      if (!isQuantumResult(result) || result.operation !== "topology" ||
          result.jobId !== value.jobId || result.engine.name !== "native" ||
          JSON.stringify(result.model) !== JSON.stringify(value.model) ||
          !consistentTopologyResult(value, result))
        throw new Error("Worker returned an invalid or mismatched topology result");
      await runs.record(value, result);
      return result;
    } finally { running = false; }
  });
  ipcMain.handle("quantum:open-atlas-source", async (event, id: unknown) => {
    trusted(event);
    if (typeof id !== "string") throw new Error("Invalid Atlas ID");
    const entry = atlasEntry(id);
    if (!entry) throw new Error("Unknown Atlas entry");
    await shell.openExternal(atlasUrl(entry));
  });
  ipcMain.handle("quantum:open-chapter51-source", async (event) => {
    trusted(event);
    await shell.openExternal(CHAPTER51_SOURCE_URL);
  });
  ipcMain.handle("quantum:status", (event) => {
    trusted(event);
    return worker.status;
  });
  ipcMain.handle("quantum:capabilities", (event) => {
    trusted(event);
    if (!worker.status.capabilities) throw new Error("Worker not ready");
    return worker.status.capabilities;
  });
  ipcMain.handle("quantum:resources", (event) => {
    trusted(event);
    return worker.resources();
  });
  ipcMain.handle("quantum:restart", (event) => {
    trusted(event);
    return worker.restart();
  });
  ipcMain.handle("quantum:save-workspace", async (event, value: unknown) => {
    trusted(event);
    assertWorkspaceSnapshot(value);
    const snapshot: WorkspaceSnapshot = { ...value, savedAt: new Date().toISOString() };
    await mkdir(app.getPath("userData"), { recursive: true });
    const temporary = `${workspaceFile}.${randomUUID()}.tmp`;
    await writeFile(temporary, JSON.stringify(snapshot, null, 2) + "\n", { flag: "wx" });
    await rename(temporary, workspaceFile);
  });
  ipcMain.handle("quantum:load-workspace", async (event) => {
    trusted(event);
    let text: string;
    try { text = await readFile(workspaceFile, "utf8"); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; throw error; }
    const value: unknown = JSON.parse(text);
    assertWorkspaceSnapshot(value);
    return value;
  });
  ipcMain.handle("quantum:list-runs", (event) => {
    trusted(event);
    return runs.list();
  });
  ipcMain.handle("quantum:consume-source-run", async (event, ...args: unknown[]) => {
    trusted(event);
    if (args.length) throw new Error("Source-run launch accepts no renderer identity");
    const intent = sourceRunIntent, argumentError = sourceRunArgumentError;
    sourceRunIntent = null; sourceRunArgumentError = null;
    if (argumentError) return { ok: false, error: argumentError };
    if (!intent) return null;
    try { return await resolveSourceRunLaunch(runs, intent); }
    catch (error) { return { ok: false, error: error instanceof Error ? error.message : String(error) }; }
  });
  ipcMain.handle("quantum:verified-run", (event,runId:unknown) => {
    trusted(event);
    if(typeof runId!=="string"||!/^[A-Za-z0-9_-]{1,100}$/.test(runId))throw new Error("Invalid saved run ID");
    return runs.verified(runId);
  });
  async function inspectSaved(runId:unknown){
    if(typeof runId!=="string"||!/^[A-Za-z0-9_-]{1,100}$/.test(runId))throw new Error("Invalid saved run ID");
    const stored=await runs.inspect(runId);
    const preflight=savedRerunPreflight(stored.job,stored,worker.status);
    const fingerprint=preflight.ready?createHash("sha256").update(JSON.stringify({
      runId,hashes:stored.hashes,capabilities:worker.status.capabilities,
      transport:worker.status.transport,connection:worker.status.connection,
    })).digest("hex"):null;
    return {...stored,preflight:{...preflight,fingerprint}};
  }
  ipcMain.handle("quantum:inspect-saved-run",(event,runId:unknown)=>{
    trusted(event);
    return inspectSaved(runId);
  });
  ipcMain.handle("quantum:rerun-saved",async(event,runId:unknown,fingerprint:unknown)=>{
    trusted(event);
    if(typeof fingerprint!=="string"||!/^[a-f0-9]{64}$/.test(fingerprint))throw new Error("Inspect the saved run before rerunning");
    if(running||evolution.isRunning)throw new Error("A calculation is already running");
    running=true;
    try{
      const inspection=await inspectSaved(runId);
      if(!inspection.preflight.ready)throw new Error(inspection.preflight.reason??"Saved job cannot run");
      if(inspection.preflight.fingerprint!==fingerprint)
        throw new Error("Saved run or worker environment changed; inspect provenance again before rerunning");
      const job=cloneSavedJob(inspection.job,randomUUID());
      assertJob(job);
      let output:unknown;
      switch(job.operation){
        case "evolve": output=await evolution.run(job);break;
        case "cavity": output=await evolution.run(job);break;
        case "lindblad": output=await evolution.run(job);break;
        case "sweep": output=await evolution.run(job);break;
        case "orbital": output=await evolution.run(job);break;
        case "oscillator_evolve": output=await evolution.run(job);break;
        case "oscillator_drive": output=await evolution.run(job);break;
        case "oscillator_pulse": output=await evolution.run(job);break;
        case "oscillator_damped": output=await evolution.run(job);break;
        case "oscillator_parametric": output=await evolution.run(job);break;
        default: output=await worker.request("quantum.run",job,
          ["many_body","circuit","topology","oscillator_anharmonic"].includes(job.operation)?60000:undefined);
      }
      if(!isQuantumResult(output)||output.operation!==job.operation||output.jobId!==job.jobId||
          output.engine.name!==job.engine||JSON.stringify(output.model)!==JSON.stringify(job.model))
        throw new Error("Worker returned an invalid or mismatched rerun result");
      if(job.operation==="diagonalize"&&
          (output.operation!=="diagonalize"||!consistentTwoLevelSpectrum(job,output,true)))
        throw new Error("Worker returned an inconsistent two-level rerun spectrum");
      return await runs.record(job,output,inspection.summary.runId);
    }finally{running=false;}
  });
  ipcMain.handle("quantum:comparison-pins", (event) => {
    trusted(event);
    return runs.comparisonPins();
  });
  ipcMain.handle("quantum:set-comparison-pins", (event,pins:unknown) => {
    trusted(event);
    if(!pins||typeof pins!=="object"||Array.isArray(pins))throw new Error("Invalid comparison pins");
    return runs.setComparisonPins(pins as import("../../../packages/contracts").RunComparisonPins);
  });
  ipcMain.handle("quantum:spectrum-run", (event, runId:unknown) => {
    trusted(event);
    if(typeof runId!=="string"||!/^[A-Za-z0-9_-]{1,100}$/.test(runId))throw new Error("Invalid spectrum run ID");
    return runs.spectrum(runId);
  });
  ipcMain.handle("quantum:rabi-run", (event, runId:unknown) => {
    trusted(event);
    if(typeof runId!=="string"||!/^[A-Za-z0-9_-]{1,100}$/.test(runId))throw new Error("Invalid Rabi run ID");
    return runs.rabi(runId);
  });
  ipcMain.handle("quantum:evolution-run", (event, runId:unknown) => {
    trusted(event);
    if(typeof runId!=="string"||!/^[A-Za-z0-9_-]{1,100}$/.test(runId))throw new Error("Invalid evolution run ID");
    return runs.evolution(runId);
  });
  ipcMain.handle("quantum:cavity-run", (event, runId:unknown) => {
    trusted(event);
    if(typeof runId!=="string"||!/^[A-Za-z0-9_-]{1,100}$/.test(runId))throw new Error("Invalid cavity run ID");
    return runs.cavity(runId);
  });
  ipcMain.handle("quantum:lindblad-run", (event, runId:unknown) => {
    trusted(event);
    if(typeof runId!=="string"||!/^[A-Za-z0-9_-]{1,100}$/.test(runId))throw new Error("Invalid Lindblad run ID");
    return runs.lindblad(runId);
  });
  ipcMain.handle("quantum:circuit-run", (event, runId:unknown) => {
    trusted(event);
    if(typeof runId!=="string"||!/^[A-Za-z0-9_-]{1,100}$/.test(runId))throw new Error("Invalid circuit run ID");
    return runs.circuit(runId);
  });
  ipcMain.handle("quantum:many-body-run", (event, runId:unknown) => {
    trusted(event);
    if(typeof runId!=="string"||!/^[A-Za-z0-9_-]{1,100}$/.test(runId))throw new Error("Invalid many-body run ID");
    return runs.manyBody(runId);
  });
  ipcMain.handle("quantum:ising-state",async(event,runId:unknown)=>{
    trusted(event);
    if(typeof runId!=="string"||!/^[A-Za-z0-9_-]{1,100}$/.test(runId))throw new Error("Invalid Ising source run ID");
    return isingStates.ensure(runId,async(job,source)=>{
      if(running||evolution.isRunning)throw new Error("A calculation is already running");
      if(worker.status.state!=="READY"||!worker.status.capabilities?.engines[job.engine]?.available)
        throw new Error(`${job.engine} Ising state engine is unavailable`);
      running=true;
      try{return await worker.request("quantum.isingState",{job,source},60000)}
      finally{running=false}
    });
  });
  ipcMain.handle("quantum:ising-quench",async(event,runId:unknown,request:unknown)=>{
    trusted(event);
    if(typeof runId!=="string"||!/^[A-Za-z0-9_-]{1,100}$/.test(runId)||!isIsingQuenchRequest(request))
      throw new Error("Invalid bounded Ising quench request");
    return isingQuenches.ensure(runId,request,async(job,source,sourceResult,quench)=>{
      if(running||evolution.isRunning)throw new Error("A calculation is already running");
      if(worker.status.state!=="READY"||!worker.status.capabilities?.engines.native.available)
        throw new Error("Native Ising quench engine is unavailable");
      running=true;
      try{return await worker.request("quantum.isingQuench",{job,source,sourceResult,quench},60000)}
      finally{running=false}
    });
  });
  ipcMain.handle("quantum:sweep-run", (event, runId:unknown) => {
    trusted(event);
    if(typeof runId!=="string"||!/^[A-Za-z0-9_-]{1,100}$/.test(runId))throw new Error("Invalid sweep run ID");
    return runs.sweep(runId);
  });
  ipcMain.handle("quantum:topology-run", (event, runId:unknown) => {
    trusted(event);
    if(typeof runId!=="string"||!/^[A-Za-z0-9_-]{1,100}$/.test(runId))throw new Error("Invalid topology run ID");
    return runs.topology(runId);
  });
  ipcMain.handle("quantum:orbital-run", (event, runId:unknown) => {
    trusted(event);
    if(typeof runId!=="string"||!/^[A-Za-z0-9_-]{1,100}$/.test(runId))throw new Error("Invalid orbital run ID");
    return runs.orbital(runId);
  });
  ipcMain.handle("quantum:oscillator-run", (event, runId:unknown) => {
    trusted(event);
    if(typeof runId!=="string"||!/^[A-Za-z0-9_-]{1,100}$/.test(runId))throw new Error("Invalid oscillator run ID");
    return runs.oscillatorFamily(runId);
  });
  ipcMain.handle("quantum:save-spectrum-study", (event, result:unknown) => {
    trusted(event);
    return spectrumStudies.save(result);
  });
  ipcMain.handle("quantum:get-spectrum-study", (event, studyId:unknown) => {
    trusted(event);
    if(typeof studyId!=="string")throw new Error("Invalid spectrum study ID");
    return spectrumStudies.get(studyId);
  });
  ipcMain.handle("quantum:list-spectrum-studies", (event) => {
    trusted(event);
    return spectrumStudies.list();
  });
  ipcMain.handle("quantum:save-ising-study", (event,value:unknown) => {
    trusted(event);return isingStudies.save(value);
  });
  ipcMain.handle("quantum:get-ising-study", (event,studyId:unknown) => {
    trusted(event);
    if(typeof studyId!=="string")throw new Error("Invalid Ising study ID");
    return isingStudies.get(studyId);
  });
  ipcMain.handle("quantum:list-ising-studies", (event) => {
    trusted(event);return isingStudies.list();
  });
  ipcMain.handle("quantum:save-hofstadter-flux-study",(event,value:unknown)=>{trusted(event);return fluxStudies.save(value);});
  ipcMain.handle("quantum:get-hofstadter-flux-study",(event,studyId:unknown)=>{
    trusted(event);if(typeof studyId!=="string")throw new Error("Invalid flux study ID");return fluxStudies.get(studyId);
  });
  ipcMain.handle("quantum:list-hofstadter-flux-studies",event=>{trusted(event);return fluxStudies.list();});
  ipcMain.handle("quantum:export-hofstadter-butterfly",async(event,studyId:unknown)=>{
    trusted(event);if(typeof studyId!=="string")throw new Error("Invalid flux study ID");
    const payload=await fluxStudies.scene(studyId);
    const selection=await dialog.showOpenDialog({title:"Choose parent folder for verified Hofstadter butterfly .qscene",properties:["openDirectory"]});
    if(selection.canceled||!selection.filePaths[0])return null;
    const reverified=await fluxStudies.scene(studyId); // Refuse changes between preview and export.
    if(reverified.scene.provenance.resultSha256!==payload.scene.provenance.resultSha256)
      throw new Error("Flux study changed after export preview");
    return writeSceneBundle(payload,selection.filePaths[0]);
  });
  ipcMain.handle("quantum:save-hofstadter-edge-study",(event,value:unknown)=>{trusted(event);return edgeStudies.save(value);});
  ipcMain.handle("quantum:get-hofstadter-edge-study",(event,studyId:unknown)=>{
    trusted(event);if(typeof studyId!=="string")throw new Error("Invalid edge study ID");return edgeStudies.get(studyId);
  });
  ipcMain.handle("quantum:list-hofstadter-edge-studies",event=>{trusted(event);return edgeStudies.list();});
  ipcMain.handle("quantum:save-rice-mele-convergence-study",(event,value:unknown)=>{trusted(event);return riceMeleStudies.save(value);});
  ipcMain.handle("quantum:get-rice-mele-convergence-study",(event,studyId:unknown)=>{
    trusted(event);if(typeof studyId!=="string")throw new Error("Invalid Rice–Mele study ID");return riceMeleStudies.get(studyId);
  });
  ipcMain.handle("quantum:list-rice-mele-convergence-studies",event=>{trusted(event);return riceMeleStudies.list();});
  ipcMain.handle("quantum:export-rice-mele-convergence-scene",async(event,studyId:unknown)=>{
    trusted(event);if(typeof studyId!=="string")throw new Error("Invalid Rice–Mele study ID");
    const initial=await riceMeleStudies.scene(studyId);
    const selection=await dialog.showOpenDialog({title:"Choose parent folder for verified Rice–Mele convergence .qscene",properties:["openDirectory"]});
    if(selection.canceled||!selection.filePaths[0])return null;
    const verified=await riceMeleStudies.scene(studyId);
    if(verified.scene.provenance.resultSha256!==initial.scene.provenance.resultSha256)
      throw new Error("Rice–Mele study changed after export preview");
    return writeSceneBundle(verified,selection.filePaths[0]);
  });
  ipcMain.handle("quantum:export-hofstadter-edge-scene",async(event,studyId:unknown)=>{
    trusted(event);if(typeof studyId!=="string")throw new Error("Invalid edge study ID");
    const payload=await edgeStudies.scene(studyId);
    const selection=await dialog.showOpenDialog({title:"Choose parent folder for verified Hofstadter bulk-edge .qscene",properties:["openDirectory"]});
    if(selection.canceled||!selection.filePaths[0])return null;
    const reverified=await edgeStudies.scene(studyId);
    if(reverified.scene.provenance.resultSha256!==payload.scene.provenance.resultSha256)
      throw new Error("Bulk-edge study changed after export preview");
    return writeSceneBundle(payload,selection.filePaths[0]);
  });
  ipcMain.handle("quantum:scene", (event, runId: unknown, view: unknown) => {
    trusted(event);
    if (typeof runId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(runId)) throw new Error("Invalid scene run ID");
    if(view!==undefined&&view!=="standard"&&view!=="bands"&&view!=="wilson"&&view!=="invariant"&&view!=="strip") throw new Error("Unsupported scene view");
    return runs.scene(runId,view);
  });
  const sceneDigest = async (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
  ipcMain.handle("quantum:scene-example", (event, request: unknown) => {
    trusted(event); assertExampleRequest(request);
    return sceneExample(request, sceneDigest);
  });
  ipcMain.handle("quantum:export-scene-example", async (event, request: unknown) => {
    trusted(event); assertExampleRequest(request);
    const payload = await sceneExample(request, sceneDigest);
    const selection = await dialog.showOpenDialog({title:"Choose parent folder for a geometry fixture bundle",properties:["openDirectory"]});
    if(selection.canceled || !selection.filePaths[0]) return null;
    return writeSceneBundle(payload,selection.filePaths[0]);
  });
  ipcMain.handle("quantum:export-scene", async (event, runId: unknown, view: unknown,format:unknown) => {
    trusted(event);
    if (typeof runId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(runId)) throw new Error("Invalid scene run ID");
    // Validate saved metadata/data before prompting. Never accept renderer paths/data.
    if(view!==undefined&&view!=="standard"&&view!=="bands"&&view!=="wilson"&&view!=="invariant"&&view!=="strip") throw new Error("Unsupported scene view");
    if(format!==undefined&&format!=="regular"&&format!=="stream")throw new Error("Unsupported scene bundle format");
    await runs.scene(runId,view);
    const selection = await dialog.showOpenDialog({ title: "Choose parent folder for a new scene bundle", properties: ["openDirectory"] });
    if (selection.canceled || !selection.filePaths[0]) return null;
    return runs.exportScene(runId, selection.filePaths[0],view,format);
  });
  ipcMain.handle("quantum:prepare-scene-handoff",async(event,runId:unknown,view:unknown,expectedResultHash:unknown)=>{
    trusted(event);
    if(typeof runId!=="string"||!/^[A-Za-z0-9_-]{1,100}$/.test(runId))throw new Error("Invalid scene run ID");
    if(view!=="standard"&&view!=="bands"&&view!=="wilson"&&view!=="invariant"&&view!=="strip")throw new Error("Unsupported scene view");
    if(typeof expectedResultHash!=="string"||!/^[a-f0-9]{64}$/.test(expectedResultHash))throw new Error("Invalid expected scene source hash");
    const preview=await runs.scene(runId,view);
    if(preview.scene.provenance.resultSha256!==expectedResultHash)throw new Error("Saved scene source changed after preview");
    const selection=await dialog.showOpenDialog({title:"Choose parent folder for a verified external-viewer .qscene handoff",properties:["openDirectory"]});
    if(selection.canceled||!selection.filePaths[0])return null;
    return runs.prepareSceneHandoff(runId,selection.filePaths[0],view,expectedResultHash);
  });
  ipcMain.handle("quantum:open-in-math3d", async (event, ...args: unknown[]) => {
    trusted(event);
    if (args.length !== 3) throw new Error("Math3D handoff accepts only run, view and result hash");
    const [runId, view, expectedResultHash] = args;
    if (typeof runId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(runId)) throw new Error("Invalid scene run ID");
    if (view !== "standard" && view !== "bands" && view !== "wilson" && view !== "invariant" && view !== "strip") throw new Error("Unsupported scene view");
    if (typeof expectedResultHash !== "string" || !/^[a-f0-9]{64}$/.test(expectedResultHash))
      throw new Error("Invalid expected scene source hash");
    const preview = await runs.scene(runId, view);
    if (preview.scene.provenance.resultSha256 !== expectedResultHash)
      throw new Error("Saved scene source changed after preview");
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed()) throw new Error("Scene window is unavailable");
    const target = await chooseMath3DTarget(win);
    if (!target) return null;
    const parent = join(app.getPath("userData"), "math3d-handoffs", randomUUID());
    await mkdir(parent, { recursive: true });
    const receipt = await runs.prepareSceneHandoff(runId, parent, view, expectedResultHash);
    await launchMath3D(target, receipt.directory);
    return receipt;
  });
  ipcMain.handle("quantum:open-qwz-study-in-math3d", async (event, ...args: unknown[]) => {
    trusted(event);
    if (args.length !== 3) throw new Error("QWZ study handoff requires run, exact result hash and Project target");
    const [runId, resultSha256, mode] = args;
    if (typeof runId !== "string" || typeof resultSha256 !== "string" || (mode !== "new" && mode !== "attach"))
      throw new TypeError("Invalid QWZ study handoff request");
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed()) throw new Error("Study window is unavailable");
    const parent = join(app.getPath("userData"), "math3d-handoffs", randomUUID());
    const receipt = await prepareQwzStudyHandoff(runs, runId, resultSha256, parent);
    const target = await chooseMath3DTarget(win);
    if (!target) return { ...receipt, launched: false };
    // Refuse a source changed while the installation picker was open.
    await runs.verifiedSource(runId, resultSha256);
    await verifyQwzStudyHandoff(receipt.directory, receipt.manifest);
    await launchMath3DStudy(target, receipt.directory, mode);
    return { ...receipt, launched: true };
  });
  ipcMain.handle("quantum:open-hofstadter-study-in-math3d", async (event, ...args: unknown[]) => {
    trusted(event);
    if (args.length !== 3) throw new Error("Hofstadter study handoff requires run, exact result hash and Project target");
    const [runId, resultSha256, mode] = args;
    if (typeof runId !== "string" || typeof resultSha256 !== "string" || (mode !== "new" && mode !== "attach"))
      throw new TypeError("Invalid Hofstadter study handoff request");
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed()) throw new Error("Study window is unavailable");
    const parent = join(app.getPath("userData"), "math3d-handoffs", randomUUID());
    const receipt = await prepareHofstadterStudyHandoff(runs, runId, resultSha256, parent);
    const target = await chooseMath3DTarget(win);
    if (!target) return { ...receipt, launched: false };
    await runs.verifiedSource(runId, resultSha256);
    await launchMath3DStudy(target, receipt.directory, mode);
    return { ...receipt, launched: true };
  });
  ipcMain.handle("quantum:import-scene-stream",async(event,...args:unknown[])=>{
    trusted(event);if(args.length)throw new Error("Stream import accepts no renderer paths");
    const selection=await dialog.showOpenDialog({title:"Open a chunked multilevel .qscene folder",properties:["openDirectory"]});if(selection.canceled||!selection.filePaths[0])return null;
    const source=await openStreamBundle(selection.filePaths[0]),id=randomUUID();while(sceneStreams.size>=2)sceneStreams.delete(sceneStreams.keys().next().value!);sceneStreams.set(id,source);return{id,manifest:source.manifest};
  });
  ipcMain.handle("quantum:scene-chunk",async(event,id:unknown,path:unknown)=>{trusted(event);if(typeof id!=="string"||typeof path!=="string"||!sceneStreams.has(id))throw new Error("Unknown scene stream handle");return sceneStreams.get(id)!.read(path);});
  ipcMain.handle("quantum:release-scene-stream",(event,id:unknown)=>{trusted(event);if(typeof id!=="string")throw new Error("Invalid scene stream handle");sceneStreams.delete(id);});
  ipcMain.handle("quantum:import-scene", async (event, ...args: unknown[]) => {
    trusted(event);
    if (args.length) throw new Error("Scene import accepts no renderer paths or arguments");
    const selection = await dialog.showOpenDialog({ title: "Open a verified .qscene folder", properties: ["openDirectory"] });
    if (selection.canceled || !selection.filePaths[0]) return null;
    const payload = await readSceneBundle(selection.filePaths[0]);
    importedScene = {
      directory: selection.filePaths[0],
      fingerprint: createHash("sha256").update(JSON.stringify(payload.scene)).digest("hex"),
    };
    return payload;
  });
  ipcMain.handle("quantum:open-imported-in-math3d", async (event, ...args: unknown[]) => {
    trusted(event);
    if (args.length) throw new Error("Imported Math3D handoff accepts no renderer paths or arguments");
    if (!importedScene) throw new Error("Open a verified scene bundle first");
    const selected = importedScene;
    const payload = await readSceneBundle(selected.directory);
    const fingerprint = createHash("sha256").update(JSON.stringify(payload.scene)).digest("hex");
    if (fingerprint !== selected.fingerprint) throw new Error("Imported scene changed after preview");
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed()) throw new Error("Scene window is unavailable");
    const target = await chooseMath3DTarget(win);
    if (!target) return null;
    await launchMath3D(target, selected.directory);
    return selected.directory;
  });
  ipcMain.handle("quantum:export-run", async (event, runId: unknown, format: unknown) => {
    trusted(event);
    if (typeof runId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(runId) ||
        typeof format !== "string" || !["csv", "svg", "manifest", "html"].includes(format)) throw new Error("Invalid run export request");
    const kind = format as RunExportFormat;
    const extension = kind === "manifest" ? "json" : kind;
    const selection = await dialog.showSaveDialog({ title: `Export ${kind.toUpperCase()} run`,
      defaultPath: join(app.getPath("documents"), `${runId}.${extension}`),
      filters: [{ name: extension.toUpperCase(), extensions: [extension] }] });
    if (selection.canceled || !selection.filePath) return null;
    await runs.export(runId, kind, selection.filePath);
    return selection.filePath;
  });
  ipcMain.handle("quantum:figure",async(event,runId:unknown)=>{
    trusted(event);
    if(typeof runId!=="string"||!/^[A-Za-z0-9_-]{1,100}$/.test(runId))throw new Error("Invalid figure source run ID");
    return runs.figure(runId);
  });
  ipcMain.handle("quantum:export-figure",async(event,runId:unknown,format:unknown,expectedResultHash:unknown)=>{
    trusted(event);
    if(typeof runId!=="string"||!/^[A-Za-z0-9_-]{1,100}$/.test(runId)||
      (format!=="svg"&&format!=="png")||typeof expectedResultHash!=="string"||!/^[a-f0-9]{64}$/.test(expectedResultHash))
      throw new Error("Invalid verified figure export request");
    const choice=await dialog.showOpenDialog({title:`Choose parent folder for ${format.toUpperCase()} scientific figure`,properties:["openDirectory"]});
    if(choice.canceled||!choice.filePaths[0])return null;
    const rasterize=async(svg:string)=>{
      const figureWindow=new BrowserWindow({width:900,height:520,show:false,frame:false,resizable:false,
        backgroundColor:"#111b24",webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,javascript:false}});
      figureWindow.webContents.setWindowOpenHandler(()=>({action:"deny"}));
      try{
        await figureWindow.loadURL(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
        return Uint8Array.from((await figureWindow.webContents.capturePage()).toPNG());
      }finally{figureWindow.destroy()}
    };
    return (await runs.exportFigure(runId,choice.filePaths[0],format,rasterize,expectedResultHash)).directory;
  });
  ipcMain.handle("quantum:export-report", async (event, runId: unknown) => {
    trusted(event);
    if (typeof runId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(runId))
      throw new Error("Invalid report source run ID");
    const choice = await dialog.showOpenDialog({ title: "Choose parent folder for verified study report",
      properties: ["openDirectory"] });
    if (choice.canceled || !choice.filePaths[0]) return null;
    return runs.exportReport(runId, choice.filePaths[0]);
  });
  ipcMain.handle("quantum:export-run-bundle",async(event,runId:unknown)=>{
    trusted(event);
    if(typeof runId!=="string"||!/^[A-Za-z0-9_-]{1,100}$/.test(runId))throw new Error("Invalid run bundle ID");
    await runs.inspect(runId);
    const selection=await dialog.showOpenDialog({title:"Choose parent folder for portable .qrun bundle",properties:["openDirectory"]});
    if(selection.canceled||!selection.filePaths[0])return null;
    return runs.exportBundle(runId,selection.filePaths[0]);
  });
  ipcMain.handle("quantum:import-run-bundle",async(event,...args:unknown[])=>{
    trusted(event);
    if(args.length)throw new Error("Run import accepts no renderer paths or arguments");
    const selection=await dialog.showOpenDialog({title:"Open a portable .qrun folder",properties:["openDirectory"]});
    if(selection.canceled||!selection.filePaths[0])return null;
    return runs.importBundle(selection.filePaths[0]);
  });
  session.defaultSession.setPermissionRequestHandler(
    (_webContents, _permission, callback) => callback(false),
  );
  session.defaultSession.setPermissionCheckHandler(() => false);
  createWindow();
  void worker.start();
  app.on("activate", () => {
    if (!BrowserWindow.getAllWindows().length) createWindow();
  });
});
app.on("window-all-closed", () => app.quit());
let quitting = false;
app.on("before-quit", (event) => {
  if (quitting) return;
  event.preventDefault();
  quitting = true;
  void Promise.all([worker.stop(), integrationBus?.close() ?? Promise.resolve()]).finally(() => app.quit());
});
