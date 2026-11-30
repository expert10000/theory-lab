"""Line-delimited JSON-RPC 2.0. stdout is reserved for protocol messages."""
import json
import os
import platform
import sys
import traceback
from jsonschema import ValidationError
from quantum_worker import __version__
from quantum_worker.contracts import validate
from quantum_worker.engines.qutip_engine import availability, diagonalize
from quantum_worker.engines.native_engine import availability as native_availability, diagonalize as native_diagonalize
from quantum_worker.engines.dynamiqs_engine import availability as dynamiqs_availability
from quantum_worker.engines.many_body import quspin_availability, solve as many_body_solve
from quantum_worker.engines.bose_hubbard import solve as bose_hubbard_solve
from quantum_worker.engines.bose_chain import solve as bose_chain_solve
from quantum_worker.engines.bose_chain_quench import solve as bose_chain_quench_solve
from quantum_worker.engines.bose_chain_open import solve as bose_chain_open_solve
from quantum_worker.engines.landau import solve as landau_solve
from quantum_worker.engines.bdg_sector import solve as bdg_sector_solve
from quantum_worker.engines.lattice_pairing import solve as lattice_pairing_solve
from quantum_worker.engines.ute2_topology import solve as ute2_topology_solve
from quantum_worker.engines.ute2_edge import solve as ute2_edge_solve
from quantum_worker.engines.ising_state import solve as ising_state_solve
from quantum_worker.engines.ising_quench import solve as ising_quench_solve
from quantum_worker.engines.qec_repetition import solve as qec_repetition_solve
from quantum_worker.engines.circuit import scqubits_availability, solve as circuit_solve
from quantum_worker.engines.topology import solve as topology_solve
from quantum_worker.engines.orbital import available as orbital_available
from quantum_worker.engines.oscillator import solve as oscillator_solve
from quantum_worker.engines.oscillator_anharmonic import solve as anharmonic_solve
from quantum_worker.jobs.manager import JobManager

MAX_MESSAGE = 65536
MANAGER = JobManager()

def capabilities():
    qutip = availability()
    native = native_availability()
    result = {"schema": "worker-capabilities/v1", "protocol": 1,
              "worker": {"version": __version__}, "python": {"version": platform.python_version()},
              "engines": {"qutip": qutip, "native": native, "dynamiqs": dynamiqs_availability(),
                          "quspin": quspin_availability(), "scqubits": scqubits_availability()},
              "operations": ["diagonalize", "evolve", "cavity", "lindblad", "sweep", "many_body", "circuit", "topology"] if qutip["available"] or native["available"] else []}
    if native["available"] and orbital_available():
        result["operations"].append("orbital")
    if native["available"]:
        result["operations"].append("oscillator")
        result["operations"].append("oscillator_evolve")
        result["operations"].append("oscillator_drive")
        result["operations"].append("oscillator_pulse")
        result["operations"].append("oscillator_damped")
        result["operations"].append("oscillator_parametric")
        result["operations"].append("oscillator_anharmonic")
    validate("worker-capabilities", result)
    return result

def resources():
    total_memory = None
    try:
        if hasattr(os, "sysconf"):
            total_memory = os.sysconf("SC_PHYS_PAGES") * os.sysconf("SC_PAGE_SIZE")
        elif sys.platform == "win32":
            import ctypes
            class MemoryStatus(ctypes.Structure):
                _fields_ = [("length", ctypes.c_ulong), ("memoryLoad", ctypes.c_ulong),
                            ("totalPhysical", ctypes.c_ulonglong), ("availablePhysical", ctypes.c_ulonglong),
                            ("totalPageFile", ctypes.c_ulonglong), ("availablePageFile", ctypes.c_ulonglong),
                            ("totalVirtual", ctypes.c_ulonglong), ("availableVirtual", ctypes.c_ulonglong),
                            ("availableExtendedVirtual", ctypes.c_ulonglong)]
            memory = MemoryStatus()
            memory.length = ctypes.sizeof(MemoryStatus)
            if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(memory)):
                total_memory = memory.totalPhysical
    except (OSError, ValueError, AttributeError):
        pass
    result = {"schema": "worker-resources/v1",
              "platform": {"system": platform.system(), "machine": platform.machine()},
              "cpu": {"logicalCores": os.cpu_count() or 1},
              "memory": {"totalBytes": total_memory},
              "job": {"activeId": MANAGER.active_job_id()}}
    validate("worker-resources", result)
    return result

def dispatch(method, params):
    if method == "quantum.boseChainOpen":
        return bose_chain_open_solve(params)
    if method == "quantum.boseChainQuench":
        return bose_chain_quench_solve(params)
    if method == "quantum.boseChain":
        return bose_chain_solve(params)
    if method == "quantum.ute2Edge":
        return ute2_edge_solve(params)
    if method == "quantum.ute2Topology":
        return ute2_topology_solve(params)
    if method == "quantum.latticePairing":
        return lattice_pairing_solve(params)
    if method == "quantum.bdgSector":
        return bdg_sector_solve(params)
    if method == "quantum.landau":
        return landau_solve(params)
    if method == "quantum.boseHubbard":
        return bose_hubbard_solve(params)
    if method == "quantum.qecRepetition":
        return qec_repetition_solve(params)
    if method == "quantum.isingQuench":
        return ising_quench_solve(params)
    if method == "quantum.isingState":
        return ising_state_solve(params)
    if method == "quantum.start":
        return MANAGER.start(params.get("job"), params.get("outputDir"))
    if method == "quantum.cancel":
        return MANAGER.cancel(params.get("jobId"))
    if method == "quantum.run":
        if params.get("operation") == "many_body":
            return many_body_solve(params)
        if params.get("operation") == "circuit":
            return circuit_solve(params)
        if params.get("operation") == "topology":
            return topology_solve(params)
        if params.get("operation") == "oscillator":
            return oscillator_solve(params)
        if params.get("operation") == "oscillator_anharmonic":
            return anharmonic_solve(params)
        if params.get("engine") == "native":
            return native_diagonalize(params)
        return diagonalize(params)
    if method == "hello":
        return {"protocol": 1, "workerVersion": __version__}
    if method == "capabilities":
        return capabilities()
    if method == "resources":
        return resources()
    if method == "health":
        return {"status": "ok"}
    if method == "shutdown":
        MANAGER.shutdown()
        return {"status": "stopping"}
    raise LookupError("Method not found")

def error(request_id, code, message):
    return {"jsonrpc": "2.0", "id": request_id, "error": {"code": code, "message": message}}

def handle(raw):
    try:
        request = json.loads(raw, parse_constant=lambda value: (_ for _ in ()).throw(ValueError(value)))
    except (ValueError, UnicodeDecodeError):
        return error(None, -32700, "Parse error"), False
    if (not isinstance(request, dict) or request.get("jsonrpc") != "2.0"
            or not isinstance(request.get("method"), str)
            or ("id" in request and (isinstance(request["id"], bool) or not isinstance(request["id"], (str, int, type(None)))))):
        return error(None, -32600, "Invalid request"), False
    request_id = request.get("id")
    notification = "id" not in request
    try:
        params = request.get("params", {})
        if not isinstance(params, dict):
            raise ValueError("params must be an object")
        result = dispatch(request["method"], params)
        response = {"jsonrpc": "2.0", "id": request_id, "result": result}
        stop = request["method"] == "shutdown"
    except (ValidationError, ValueError) as exc:
        response, stop = error(request_id, -32602, str(exc).splitlines()[0]), False
    except LookupError:
        response, stop = error(request_id, -32601, "Method not found"), False
    except Exception:
        traceback.print_exc(file=sys.stderr)
        response, stop = error(request_id, -32603, "Worker calculation failed; inspect worker diagnostics"), False
    return (None if notification else response), stop

def main():
    while True:
        raw = sys.stdin.buffer.readline(MAX_MESSAGE + 1)
        if not raw:
            break
        if len(raw) > MAX_MESSAGE:
            response, stop = error(None, -32600, "Message exceeds 64 KiB"), True
        else:
            response, stop = handle(raw)
        if response is not None:
            MANAGER.write_response(response)
        if stop:
            break

if __name__ == "__main__":
    main()
