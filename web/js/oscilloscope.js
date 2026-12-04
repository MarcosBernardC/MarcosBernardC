const canvas = document.querySelector("#scope");
const ctx = canvas.getContext("2d");

const waveformInput = document.querySelector("#waveform");
const frequencyInput = document.querySelector("#frequency");
const timebaseInput = document.querySelector("#timebase");
const amplitudeInput = document.querySelector("#amplitude");
const triggerSlopeInput = document.querySelector("#trigger-slope");
const triggerLevelInput = document.querySelector("#trigger-level");
const pauseButton = document.querySelector("#pause");

const frequencyValue = document.querySelector("#frequency-value");
const timebaseValue = document.querySelector("#timebase-value");
const amplitudeValue = document.querySelector("#amplitude-value");
const triggerLevelValue = document.querySelector("#trigger-level-value");

const frequencyReadout = document.querySelector("#frequency-readout");
const timebaseReadout = document.querySelector("#timebase-readout");
const voltageReadout = document.querySelector("#voltage-readout");

const triggerModeInput = document.querySelector("#trigger-mode");

let paused = false;
let animationFrame = 0;

let elapsedTime = 0;
let previousFrame = 0;

let triggerTime = 0;
let lastScanTime = 0;

const TRIGGER_POSITION = 0.2;
const SWEEP_DRIFT = 0.0008;
const TRIGGER_SCAN_STEPS = 64;

function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function signal(type, phase) {
    const cycle = phase / (2 * Math.PI);
    const fraction = cycle - Math.floor(cycle);

    switch (type) {
        case "square":
            return Math.sin(phase) >= 0 ? 1 : -1;

        case "triangle":
            return (2 / Math.PI) * Math.asin(Math.sin(phase));

        case "sawtooth":
            return 2 * fraction - 1;

        default:
            return Math.sin(phase);
    }
}

function drawGrid(width, height) {
    ctx.strokeStyle = "rgba(91, 165, 147, .18)";
    ctx.lineWidth = 1;
    ctx.beginPath();

    for (let x = 0; x <= width; x += width / 10) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
    }

    for (let y = 0; y <= height; y += height / 8) {
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
    }

    ctx.stroke();

    ctx.strokeStyle = "rgba(111, 226, 190, .34)";
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.moveTo(0, height / 2);
    ctx.lineTo(width, height / 2);
    ctx.stroke();
    ctx.setLineDash([]);
}

function detectTrigger(from, to, frequency, threshold) {
    if (threshold < -1 || threshold > 1) {
        return null;
    }

    const period = 1 / frequency;
    const step = period / TRIGGER_SCAN_STEPS;
    const slope = triggerSlopeInput.value;
    const type = waveformInput.value;

    let previousTime = from;
    let previousValue = signal(
        type,
        2 * Math.PI * frequency * previousTime
    );

    let detectedTime = null;

    while (previousTime < to) {
        const currentTime = Math.min(previousTime + step, to);

        const currentValue = signal(
            type,
            2 * Math.PI * frequency * currentTime
        );

        const rising =
            previousValue < threshold &&
            currentValue >= threshold;

        const falling =
            previousValue > threshold &&
            currentValue <= threshold;

        if (
            (slope === "rising" && rising) ||
            (slope === "falling" && falling)
        ) {
            const difference = currentValue - previousValue;

            const ratio = difference === 0
                ? 0
                : (threshold - previousValue) / difference;

            detectedTime =
                previousTime + (currentTime - previousTime) * ratio;
        }

        previousTime = currentTime;
        previousValue = currentValue;
    }

    return detectedTime;
}

function drawTriggerLevel(height, amplitude) {
    const level = Number(triggerLevelInput.value);

    if (Math.abs(level) > amplitude) {
        return;
    }

    const center = height / 2;
    const scale = height * 0.39 * (amplitude / 4);
    const y = center - (level / amplitude) * scale;

    ctx.save();

    ctx.strokeStyle = "rgba(255, 190, 90, .75)";
    ctx.fillStyle = "rgba(255, 190, 90, .9)";
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 5]);

    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.clientWidth, y);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.font = "10px monospace";
    ctx.fillText("TRIG", 7, y - 6);

    ctx.restore();
}

function render(now) {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;

    if (!width || !height) {
        animationFrame = requestAnimationFrame(render);
        return;
    }

    // SIGNAL GENERATOR
    const frequency = Number(frequencyInput.value) * 1000;
    const amplitude = Number(amplitudeInput.value);

    // TIMEBASE
    const timePerDivision = Number(timebaseInput.value) / 1000;
    const visibleTime = timePerDivision * 10;

    // INDEPENDENT CLOCK
    if (previousFrame !== 0 && !paused) {
        const delta = Math.min((now - previousFrame) / 1000, 0.05);
        elapsedTime += delta;
    }

    previousFrame = now;

	// TRIGGER MODES
	const triggerMode = triggerModeInput.value;
	const threshold = Number(triggerLevelInput.value) / amplitude;

	if (!paused) {
	    if (triggerMode === "off") {
		// Free-running sweep: no synchronization.
		triggerTime = elapsedTime;
	    } else {
		const detected = detectTrigger(
		    lastScanTime,
		    elapsedTime,
		    frequency,
		    threshold
		);

		if (detected !== null) {
		    triggerTime = detected;
		}

		lastScanTime = elapsedTime;
	    }
	}

    ctx.clearRect(0, 0, width, height);
    drawGrid(width, height);

    const center = height / 2;
    const scale = height * 0.39 * (amplitude / 4);

    drawTriggerLevel(height, amplitude);

    // TRIGGERED SWEEP
    ctx.beginPath();

    for (let x = 0; x <= width; x += 1) {
        const position = x / width;

	const drift = Math.sin(elapsedTime * 2 * Math.PI * 0.7) * SWEEP_DRIFT;

	const timeAtPixel =
	    triggerTime +
	    (position - TRIGGER_POSITION + drift) * visibleTime;

        const phase = 2 * Math.PI * frequency * timeAtPixel;

        const value = signal(waveformInput.value, phase);
        const y = center - value * scale;

        if (x === 0) {
            ctx.moveTo(x, y);
        } else {
            ctx.lineTo(x, y);
        }
    }

    ctx.shadowColor = "#6dffc1";
    ctx.shadowBlur = 13;
    ctx.strokeStyle = "#6dffc1";
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Trigger position marker
    ctx.strokeStyle = "rgba(255, 190, 90, .7)";
    ctx.setLineDash([3, 5]);
    ctx.beginPath();
    ctx.moveTo(width * TRIGGER_POSITION, 0);
    ctx.lineTo(width * TRIGGER_POSITION, height);
    ctx.stroke();
    ctx.setLineDash([]);

    animationFrame = requestAnimationFrame(render);
}

function updateReadouts() {
    const frequency = Number(frequencyInput.value);
    const timebase = Number(timebaseInput.value);
    const amplitude = Number(amplitudeInput.value);
    const triggerLevel = Number(triggerLevelInput.value);

    frequencyValue.textContent = `${frequency.toFixed(1)} kHz`;
    frequencyReadout.textContent = `${frequency.toFixed(1)} kHz`;

    timebaseValue.textContent = `${timebase} ms`;
    timebaseReadout.textContent = `TIMEBASE · ${timebase} ms/div`;

    amplitudeValue.textContent = `${amplitude.toFixed(1)} V`;
    voltageReadout.textContent = `${(amplitude / 2).toFixed(1)} V/div`;

    triggerLevelValue.textContent = `${triggerLevel.toFixed(1)} V`;
}

function resetTriggerScan() {
    lastScanTime = elapsedTime;
}

[
    frequencyInput,
    timebaseInput,
    amplitudeInput,
    waveformInput,
    triggerSlopeInput,
    triggerLevelInput
].forEach((input) => {
    input.addEventListener("input", () => {
        updateReadouts();
        resetTriggerScan();
    });
});

pauseButton.addEventListener("click", () => {
    paused = !paused;

    pauseButton.textContent = paused ? "▶ Resume" : "Ⅱ Pause";
    pauseButton.setAttribute("aria-pressed", String(paused));

    if (!paused) {
        previousFrame = 0;
    }
});

window.addEventListener("resize", resizeCanvas);
new ResizeObserver(resizeCanvas).observe(canvas);

updateReadouts();
resizeCanvas();

animationFrame = requestAnimationFrame(render);
