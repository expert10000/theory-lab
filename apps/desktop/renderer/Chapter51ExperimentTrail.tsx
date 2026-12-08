import { useState } from "react";

const steps = [
  { label: "Spatial states", selector: '[data-testid="spatial-double-well-lab"]' },
  { label: "Barrier control", selector: '[data-testid="spatial-barrier-lab"]' },
  { label: "Tunneling", selector: '[data-testid="spatial-well-dynamics-lab"]' },
  { label: "Finite-rate sweep", selector: '[data-testid="spatial-well-sweep-lab"]' },
  { label: "Return map", selector: '[data-testid="spatial-well-interference-map-lab"]' },
  { label: "Shaped crossings", selector: '[data-testid="spatial-well-shaped-crossings-lab"]' },
  { label: "Pulse search", selector: '[data-testid="spatial-well-pulse-search-lab"]' },
  { label: "Sensitivity", selector: '[data-testid="spatial-well-pulse-robustness-lab"]' },
  { label: "Return fidelity", selector: '[data-testid="spatial-well-return-fidelity-lab"]' },
  { label: "Return phase", selector: '[data-testid="spatial-well-return-phase-lab"]' },
  { label: "Asymmetric returns", selector: '[data-testid="spatial-well-asymmetric-return-lab"]' },
  { label: "Hold detuning", selector: '[data-testid="spatial-well-hold-detuning-lab"]' },
  { label: "Control atlas", selector: '[data-testid="spatial-well-control-atlas-lab"]' },
  { label: "Six-pulse challenge", selector: '[data-testid="spatial-well-shortlist-robustness-lab"]' },
  { label: "Timing sensitivity", selector: '[data-testid="spatial-well-timing-sensitivity-lab"]' },
  { label: "Robust selection", selector: '[data-testid="spatial-well-robust-selection-lab"]' },
  { label: "Pulse comparison", selector: '[data-testid="spatial-well-robust-comparison"]' },
  { label: "Hold fringes", selector: '[data-testid="spatial-well-finalist-fringes-lab"]' },
  { label: "Fringe features", selector: '[data-testid="spatial-well-fringe-features-lab"]' },
] as const;

export function Chapter51ExperimentTrail() {
  const [message, setMessage] = useState("");
  function visit(index: number) {
    const target = document.querySelector<HTMLElement>(steps[index].selector);
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
      setMessage(`Showing ${steps[index].label}.`);
    } else {
      document.querySelector<HTMLElement>(steps[4].selector)?.scrollIntoView({ behavior: "smooth", block: "start" });
      setMessage("Save the parent Chapter 51 study to unlock this experiment.");
    }
  }
  return <nav className="ch51-trail" aria-label="Chapter 51 experiment trail" data-testid="chapter51-experiment-trail">
    <div><p className="eyebrow">VOLUME VIII · CHAPTER 51</p><h3>Follow the well from spectrum to control.</h3>
      <p>Each step saves a finite 1D calculation. Open its verified frames in Math3D from the study card.</p></div>
    <div className="ch51-trail-steps">{steps.map((step, index) => <button key={step.label} type="button"
      onClick={() => visit(index)} aria-label={`Go to ${step.label}`}><span>{String(index + 1).padStart(2, "0")}</span>{step.label}<b>↗</b></button>)}</div>
    <p className="ch51-trail-status" role="status">{message}</p>
  </nav>;
}
