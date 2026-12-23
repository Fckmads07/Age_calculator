const formEl = document.getElementById("age-form");
const birthdayEl = document.getElementById("birthday");
const resultEl = document.getElementById("result");
const readoutEl = document.getElementById("readout");
const ageNumberEl = document.getElementById("age-number");
const ageUnitEl = document.getElementById("age-unit");
const ageSubEl = document.getElementById("age-sub");
const statExtraEl = document.getElementById("stat-extra");
const statTotalDaysEl = document.getElementById("stat-total-days");
const statNextBdayEl = document.getElementById("stat-next-bday");
const statBdayNoteEl = document.getElementById("stat-bday-note");
const legendEl = document.getElementById("decade-legend");
const canvas = document.getElementById("solar-canvas");
const heroEl = document.querySelector(".hero");
const hudEl = document.querySelector(".hud");

// Today as YYYY-MM-DD in local time, so the date picker can't go past today
const todayInit = getTodayLocal();
birthdayEl.max = formatLocalISO(todayInit);

// Palette shifting smoothly by decade (glacier blue -> solar gold -> coral -> twilight)
const DECADE_COLORS = [
    { label: "0-9", rgb: [137, 207, 240] },
    { label: "10-19", rgb: [98, 166, 224] },
    { label: "20-29", rgb: [244, 201, 93] },
    { label: "30-39", rgb: [236, 164, 72] },
    { label: "40-49", rgb: [238, 126, 94] },
    { label: "50-59", rgb: [230, 98, 108] },
    { label: "60-69", rgb: [192, 118, 174] },
    { label: "70+", rgb: [158, 206, 236] }
];

const SPIRAL_DURATION_MS = 3000;
const MS_PER_DAY = 86400000;

const reducedMotionQuery = window.matchMedia
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : null;
let prefersReducedMotion = Boolean(reducedMotionQuery && reducedMotionQuery.matches);

// Scene state for the 3D solar system
let ctx = null;
let viewWidth = window.innerWidth;
let viewHeight = window.innerHeight;
let dpr = 1;
let rafId = 0;
let lastFrameTime = 0;
let pausedAt = 0;

const scene = {
    mode: "idle", // "idle" | "animating" | "settled"
    idleAngle: 0.9,
    spinAngle: 0,
    targetOrbits: 0,
    displayedOrbits: 0,
    animStart: 0,
    startAngle: -Math.PI * 0.5,
    ageDetails: null,
    camYaw: 0.35,
    camPitch: 0.52,
    camDist: 5.5,
    targetYaw: 0.35,
    targetPitch: 0.52,
    targetDist: 5.5,
    stars: buildStars(150)
};

// Safely initialize 2D canvas without breaking the calculator if unavailable
if (canvas && typeof canvas.getContext === "function") {
    try {
        ctx = canvas.getContext("2d");
    } catch (_err) {
        ctx = null;
    }
}

function getTodayLocal() {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function formatLocalISO(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function parseLocalDate(value) {
    // Parse "YYYY-MM-DD" as a local date: new Date("YYYY-MM-DD") is UTC midnight,
    // which shifts to the previous day in negative UTC offsets.
    if (typeof value !== "string") return null;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) return null;

    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (!year || month < 1 || month > 12 || day < 1 || day > 31) return null;

    const date = new Date(0);
    date.setFullYear(year, month - 1, day);
    date.setHours(0, 0, 0, 0);
    if (
        date.getFullYear() !== year ||
        date.getMonth() !== month - 1 ||
        date.getDate() !== day
    ) {
        return null;
    }
    return date;
}

function isLeapYear(year) {
    return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function birthdayInYear(monthIndex, day, year) {
    // Feb 29 birthdays are observed on Feb 28 in non-leap years
    const adjustedDay = monthIndex === 1 && day === 29 && !isLeapYear(year) ? 28 : day;
    const date = new Date(0);
    date.setFullYear(year, monthIndex, adjustedDay);
    date.setHours(0, 0, 0, 0);
    return date;
}

function diffDaysLocal(startDate, endDate) {
    // Use UTC midnight stamps so daylight saving transitions never skip a day
    const startUtc = Date.UTC(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
    const endUtc = Date.UTC(endDate.getFullYear(), endDate.getMonth(), endDate.getDate());
    return Math.round((endUtc - startUtc) / MS_PER_DAY);
}

function addMonthsClamped(baseDate, monthsToAdd) {
    const targetMonthTotal = baseDate.getMonth() + monthsToAdd;
    const targetYear = baseDate.getFullYear() + Math.floor(targetMonthTotal / 12);
    const targetMonth = ((targetMonthTotal % 12) + 12) % 12;
    const lastDayOfMonth = new Date(targetYear, targetMonth + 1, 0).getDate();
    const day = Math.min(baseDate.getDate(), lastDayOfMonth);
    const result = new Date(0);
    result.setFullYear(targetYear, targetMonth, day);
    result.setHours(0, 0, 0, 0);
    return result;
}

function getAgeDetails(birthdayValue) {
    const birthDate = parseLocalDate(birthdayValue);
    if (!birthDate) return { error: "invalid" };

    const today = getTodayLocal();
    const totalDays = diffDaysLocal(birthDate, today);
    if (totalDays < 0) return { error: "future" };

    const bMonth = birthDate.getMonth();
    const bDay = birthDate.getDate();
    const isLeapDayBirth = bMonth === 1 && bDay === 29;
    const currentYear = today.getFullYear();

    const thisYearBirthday = birthdayInYear(bMonth, bDay, currentYear);
    const hasHadBirthdayThisYear = diffDaysLocal(thisYearBirthday, today) >= 0;

    const years = currentYear - birthDate.getFullYear() - (hasHadBirthdayThisYear ? 0 : 1);
    const lastBirthday = hasHadBirthdayThisYear
        ? thisYearBirthday
        : birthdayInYear(bMonth, bDay, currentYear - 1);
    const nextBirthday = hasHadBirthdayThisYear
        ? birthdayInYear(bMonth, bDay, currentYear + 1)
        : thisYearBirthday;

    let extraMonths = (today.getFullYear() - lastBirthday.getFullYear()) * 12 +
        (today.getMonth() - lastBirthday.getMonth());
    let anchor = addMonthsClamped(lastBirthday, extraMonths);
    if (diffDaysLocal(anchor, today) < 0) {
        extraMonths -= 1;
        anchor = addMonthsClamped(lastBirthday, extraMonths);
    }
    // Born on Feb 29: Feb 28 of a leap year is 12 months after the last Feb 28, but not yet the birthday
    if (extraMonths === 12) {
        extraMonths = 11;
        anchor = addMonthsClamped(lastBirthday, extraMonths);
    }
    const extraDays = diffDaysLocal(anchor, today);

    const isBirthdayToday = diffDaysLocal(thisYearBirthday, today) === 0;
    const daysUntilNext = isBirthdayToday ? 0 : diffDaysLocal(today, nextBirthday);

    const yearSpanDays = Math.max(1, diffDaysLocal(lastBirthday, nextBirthday));
    const daysSinceBirthday = diffDaysLocal(lastBirthday, today);
    const fractionalYear = isBirthdayToday ? 0 : daysSinceBirthday / yearSpanDays;

    return {
        years,
        extraMonths,
        extraDays,
        totalDays,
        daysUntilNext,
        isBirthdayToday,
        isLeapDayBirth,
        totalOrbits: years + fractionalYear
    };
}

function pluralize(count, singular, plural) {
    return `${count.toLocaleString()} ${count === 1 ? singular : plural}`;
}

function showMessage(text, srOnly) {
    resultEl.textContent = text;
    resultEl.classList.toggle("is-sr-only", Boolean(srOnly));
}

function renderLegend(years) {
    while (legendEl.firstChild) {
        legendEl.removeChild(legendEl.firstChild);
    }
    const maxDecadeIndex = Math.min(DECADE_COLORS.length - 1, Math.floor(Math.max(0, years) / 10));
    for (let i = 0; i <= maxDecadeIndex; i += 1) {
        const entry = DECADE_COLORS[i];
        const item = document.createElement("span");
        item.className = "legend-item";

        const swatch = document.createElement("span");
        swatch.className = "legend-swatch";
        swatch.style.backgroundColor = `rgb(${entry.rgb[0]}, ${entry.rgb[1]}, ${entry.rgb[2]})`;

        const text = document.createElement("span");
        text.textContent = `${entry.label} yrs`;

        item.appendChild(swatch);
        item.appendChild(text);
        legendEl.appendChild(item);
    }
}

function updateStatsText(details) {
    const extraText = `${pluralize(details.extraMonths, "month", "months")}, ${pluralize(details.extraDays, "day", "days")}`;
    statExtraEl.textContent = extraText;
    statTotalDaysEl.textContent = pluralize(details.totalDays, "day", "days");
    statNextBdayEl.textContent = details.isBirthdayToday
        ? "Today"
        : pluralize(details.daysUntilNext, "day", "days");

    if (details.isLeapDayBirth) {
        statBdayNoteEl.textContent = "Feb 28 in non-leap years";
        statBdayNoteEl.hidden = false;
    } else {
        statBdayNoteEl.textContent = "";
        statBdayNoteEl.hidden = true;
    }

    renderLegend(details.years);
}

function updateHeroAge(years) {
    ageNumberEl.textContent = String(years);
    ageUnitEl.textContent = years === 1 ? "year old" : "years old";
    ageSubEl.textContent = years === 1
        ? "orbit completed around the Sun"
        : "orbits completed around the Sun";
}

function calculateAge(event) {
    event.preventDefault();
    const birthdayValue = birthdayEl.value;

    if (birthdayValue === "") {
        readoutEl.hidden = true;
        readoutEl.classList.remove("is-complete");
        showMessage("Please enter your birthday.", false);
        return;
    }

    const details = getAgeDetails(birthdayValue);
    if (details.error === "invalid") {
        readoutEl.hidden = true;
        readoutEl.classList.remove("is-complete");
        showMessage("Please enter a valid date.", false);
        return;
    }
    if (details.error === "future") {
        readoutEl.hidden = true;
        readoutEl.classList.remove("is-complete");
        showMessage("That date is in the future.", false);
        return;
    }

    // Accessible final status without announcing every frame of the counter
    const statusText = `Your age is: ${details.years} ${details.years === 1 ? "year" : "years"} old, ` +
        `${pluralize(details.extraMonths, "month", "months")} and ${pluralize(details.extraDays, "day", "days")}. ` +
        `${pluralize(details.totalDays, "day", "days")} lived. ` +
        (details.isBirthdayToday
            ? "Happy birthday today."
            : `${pluralize(details.daysUntilNext, "day", "days")} until your next birthday.`);
    showMessage(statusText, true);

    scene.ageDetails = details;
    scene.targetOrbits = details.totalOrbits;
    updateStatsText(details);

    const metrics = getSpiralMetrics(details.totalOrbits);
    scene.targetPitch = 0.62;
    scene.targetDist = computeFittedDistance(metrics.outerRadius, metrics.heightSpan);
    scene.targetYaw = scene.camYaw + 0.45;

    readoutEl.hidden = false;

    if (prefersReducedMotion || !ctx) {
        scene.mode = "settled";
        scene.displayedOrbits = details.totalOrbits;
        scene.camPitch = scene.targetPitch;
        scene.camDist = scene.targetDist;
        scene.camYaw = scene.targetYaw;
        updateHeroAge(details.years);
        readoutEl.classList.add("is-complete");
        if (ctx) drawScene(performance.now());
        return;
    }

    readoutEl.classList.remove("is-complete");
    scene.mode = "animating";
    scene.displayedOrbits = 0;
    scene.animStart = performance.now();
    updateHeroAge(0);
    startLoop();
}

// --- Hand-written 3D solar system renderer ---

function buildStars(count) {
    const stars = [];
    for (let i = 0; i < count; i += 1) {
        // Deterministic pseudo-random distribution on a surrounding sphere
        const theta = ((i * 137.508) % 360) * (Math.PI / 180);
        const y = 1 - (i / (count - 1)) * 2;
        const r = Math.sqrt(Math.max(0, 1 - y * y));
        const dist = 16 + (i % 7) * 2.1;
        const tint = i % 9 === 0 ? [244, 215, 146] : i % 5 === 0 ? [175, 222, 248] : [224, 234, 248];
        stars.push({
            x: Math.cos(theta) * r * dist,
            y: y * dist,
            z: Math.sin(theta) * r * dist,
            size: 0.7 + (i % 4) * 0.42,
            alpha: 0.25 + (i % 6) * 0.11,
            phase: i * 1.37,
            tint
        });
    }
    return stars;
}

function getSpiralMetrics(totalOrbits) {
    const safeOrbits = Math.max(0.05, totalOrbits);
    const rStart = totalOrbits < 1 ? 1.55 : 1.08;
    const radialSpan = totalOrbits < 1 ? 0 : Math.min(2.35, Math.max(0.5, Math.sqrt(safeOrbits) * 0.28));
    const heightSpan = totalOrbits < 1 ? 0 : Math.min(1.65, totalOrbits * 0.045);
    return {
        rStart,
        radialSpan,
        outerRadius: rStart + radialSpan,
        heightSpan
    };
}

function spiralPoint(t, totalOrbits, metrics) {
    const ratio = totalOrbits > 0 ? Math.min(1, t / totalOrbits) : 0;
    const angle = scene.startAngle + t * Math.PI * 2;
    const radius = metrics.rStart + metrics.radialSpan * ratio;
    const y = (ratio - 0.5) * metrics.heightSpan;
    return {
        x: Math.cos(angle) * radius,
        y,
        z: Math.sin(angle) * radius
    };
}

function computeFittedDistance(outerRadius, heightSpan) {
    const aspect = viewWidth / Math.max(1, viewHeight);
    const horizontalFactor = aspect < 0.8 ? 2.35 : 2.15;
    const span = Math.max(outerRadius * horizontalFactor, (heightSpan + outerRadius * 1.1) * 1.45);
    return Math.max(5.8, span);
}

function rotateWorldToCamera(x, y, z, yaw, pitch) {
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const x1 = x * cosY - z * sinY;
    const z1 = x * sinY + z * cosY;

    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);
    const y2 = y * cosP + z1 * sinP;
    const z2 = -y * sinP + z1 * cosP;
    return { x: x1, y: y2, z: z2 };
}

function project(x, y, z, cx, cy, focal) {
    const camSpace = rotateWorldToCamera(x, y, z, scene.camYaw, scene.camPitch);
    const cz = camSpace.z + scene.camDist;
    if (cz <= 0.25) return null;
    const scale = focal / cz;
    return {
        x: cx + camSpace.x * scale,
        y: cy - camSpace.y * scale,
        z: cz,
        scale
    };
}

function decadeColorAt(orbitYear) {
    const pos = Math.max(0, orbitYear) / 10;
    const maxIdx = DECADE_COLORS.length - 1;
    const idx = Math.min(maxIdx, Math.floor(pos));
    const nextIdx = Math.min(maxIdx, idx + 1);
    const frac = pos - Math.floor(pos);
    // Blend softly across the last 12% of each decade
    const blend = frac > 0.88 && idx < maxIdx ? (frac - 0.88) / 0.12 : 0;
    const a = DECADE_COLORS[idx].rgb;
    const b = DECADE_COLORS[nextIdx].rgb;
    return [
        Math.round(a[0] + (b[0] - a[0]) * blend),
        Math.round(a[1] + (b[1] - a[1]) * blend),
        Math.round(a[2] + (b[2] - a[2]) * blend)
    ];
}

function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function drawSun(sunProj, nowSec) {
    const coreR = Math.max(10, 0.34 * sunProj.scale);
    const pulse = 1 + Math.sin(nowSec * 1.9) * 0.04;

    // Outer soft solar halo
    const halo = ctx.createRadialGradient(sunProj.x, sunProj.y, coreR * 0.3, sunProj.x, sunProj.y, coreR * 3.7 * pulse);
    halo.addColorStop(0, "rgba(255, 228, 148, 0.85)");
    halo.addColorStop(0.22, "rgba(244, 194, 82, 0.34)");
    halo.addColorStop(0.55, "rgba(235, 111, 99, 0.1)");
    halo.addColorStop(1, "rgba(235, 111, 99, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(sunProj.x, sunProj.y, coreR * 3.7 * pulse, 0, Math.PI * 2);
    ctx.fill();

    // Solar sphere body
    const core = ctx.createRadialGradient(
        sunProj.x - coreR * 0.25,
        sunProj.y - coreR * 0.25,
        coreR * 0.1,
        sunProj.x,
        sunProj.y,
        coreR
    );
    core.addColorStop(0, "#fff8de");
    core.addColorStop(0.45, "#f9d678");
    core.addColorStop(0.85, "#e69f40");
    core.addColorStop(1, "#c86c3c");
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(sunProj.x, sunProj.y, coreR, 0, Math.PI * 2);
    ctx.fill();
}

function drawEarth(earthWorld, earthProj, spinAngle) {
    const r = Math.max(6, 0.145 * earthProj.scale);

    // Light vector from Earth toward the Sun at (0, 0, 0)
    const len = Math.hypot(earthWorld.x, earthWorld.y, earthWorld.z) || 1;
    const lxWorld = -earthWorld.x / len;
    const lyWorld = -earthWorld.y / len;
    const lzWorld = -earthWorld.z / len;
    const lightCam = rotateWorldToCamera(lxWorld, lyWorld, lzWorld, scene.camYaw, scene.camPitch);
    const sx = lightCam.x;
    const sy = -lightCam.y;
    const sz = lightCam.z; // < 0 means Sun is in front of Earth, > 0 means behind

    ctx.save();
    ctx.beginPath();
    ctx.arc(earthProj.x, earthProj.y, r, 0, Math.PI * 2);
    ctx.clip();

    // Dark night-side base
    ctx.fillStyle = "#0b1c36";
    ctx.fillRect(earthProj.x - r, earthProj.y - r, r * 2, r * 2);

    // Day-side ocean glow shifted toward the Sun direction
    const dayShift = Math.max(0.15, 0.65 - Math.max(0, sz) * 0.45);
    const litGrad = ctx.createRadialGradient(
        earthProj.x + sx * r * dayShift,
        earthProj.y + sy * r * dayShift,
        r * 0.08,
        earthProj.x + sx * r * 0.25,
        earthProj.y + sy * r * 0.25,
        r * 1.45
    );
    litGrad.addColorStop(0, "#b8e6fa");
    litGrad.addColorStop(0.32, "#62b5df");
    litGrad.addColorStop(0.68, "#1f5a92");
    litGrad.addColorStop(1, "#0b1c36");
    ctx.fillStyle = litGrad;
    ctx.fillRect(earthProj.x - r, earthProj.y - r, r * 2, r * 2);

    // Subtle rotating meridian bands so the sphere reads clearly as spinning 3D Earth
    ctx.strokeStyle = "rgba(218, 244, 255, 0.28)";
    ctx.lineWidth = Math.max(0.8, r * 0.06);
    for (let m = 0; m < 3; m += 1) {
        const angle = spinAngle + (m * Math.PI) / 3;
        const rx = Math.abs(Math.cos(angle)) * r;
        ctx.beginPath();
        ctx.ellipse(earthProj.x, earthProj.y, Math.max(0.5, rx), r, 0.16, 0, Math.PI * 2);
        ctx.stroke();
    }

    // Terminator shadow deepening when Earth passes in front of the Sun
    const shadowAlpha = Math.max(0.38, Math.min(0.92, 0.62 + sz * 0.35));
    const shadowGrad = ctx.createRadialGradient(
        earthProj.x - sx * r * 0.72,
        earthProj.y - sy * r * 0.72,
        r * 0.15,
        earthProj.x - sx * r * 0.38,
        earthProj.y - sy * r * 0.38,
        r * 1.25
    );
    shadowGrad.addColorStop(0, `rgba(4, 10, 24, ${shadowAlpha.toFixed(2)})`);
    shadowGrad.addColorStop(0.55, `rgba(4, 10, 24, ${(shadowAlpha * 0.45).toFixed(2)})`);
    shadowGrad.addColorStop(1, "rgba(4, 10, 24, 0)");
    ctx.fillStyle = shadowGrad;
    ctx.fillRect(earthProj.x - r, earthProj.y - r, r * 2, r * 2);

    ctx.restore();

    // Thin atmospheric glow arc strictly on the Sun-facing rim
    const sunAngle = Math.atan2(sy, sx);
    ctx.strokeStyle = "rgba(184, 230, 250, 0.85)";
    ctx.lineWidth = Math.max(1.2, r * 0.11);
    ctx.beginPath();
    ctx.arc(earthProj.x, earthProj.y, r + 0.5, sunAngle - 1.1, sunAngle + 1.1);
    ctx.stroke();
}

// Centre the scene in the space the title and the panel leave free, easing towards it
function frameScene() {
    const hud = hudEl.getBoundingClientRect();
    const top = heroEl.getBoundingClientRect().bottom;
    const beside = hud.left > viewWidth * 0.4;
    const right = beside ? hud.left : viewWidth;
    const bottom = beside ? viewHeight : hud.top;
    const height = Math.max(170, bottom - top);
    const goal = {
        cx: right / 2,
        cy: top + height / 2,
        focal: Math.min(right * 0.94, height * (scene.mode === "idle" ? 1.7 : 1.45))
    };
    const ease = scene.frame && scene.mode === "animating" && !prefersReducedMotion ? 0.08 : 1;
    const from = scene.frame || goal;
    scene.frame = {};
    for (const key of Object.keys(goal)) scene.frame[key] = from[key] + (goal[key] - from[key]) * ease;
    return scene.frame;
}

function drawScene(nowMs) {
    if (!ctx) return;

    const nowSec = nowMs * 0.001;
    const { cx, cy, focal } = frameScene();

    // Clear with deep midnight blue gradient so canvas stands cleanly on its own
    const bg = ctx.createRadialGradient(cx, cy, 20, cx, cy, Math.max(viewWidth, viewHeight) * 0.78);
    bg.addColorStop(0, "#0d1f40");
    bg.addColorStop(0.52, "#060e1f");
    bg.addColorStop(1, "#030712");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, viewWidth, viewHeight);

    const drawQueue = [];

    // 1. Background 3D starfield
    for (let i = 0; i < scene.stars.length; i += 1) {
        const star = scene.stars[i];
        const p = project(star.x, star.y, star.z, cx, cy, focal);
        if (!p) continue;
        const twinkle = 0.78 + Math.sin(nowSec * 1.4 + star.phase) * 0.22;
        const alpha = star.alpha * twinkle;
        drawQueue.push({
            z: p.z + 100,
            draw: () => {
                ctx.fillStyle = `rgba(${star.tint[0]}, ${star.tint[1]}, ${star.tint[2]}, ${alpha.toFixed(2)})`;
                ctx.beginPath();
                ctx.arc(p.x, p.y, star.size, 0, Math.PI * 2);
                ctx.fill();
            }
        });
    }

    // 2. Reference ecliptic orbit ring
    const refRadius = 1.65;
    const ringSteps = 64;
    for (let i = 0; i < ringSteps; i += 1) {
        const a0 = (i / ringSteps) * Math.PI * 2;
        const a1 = ((i + 1) / ringSteps) * Math.PI * 2;
        const p0 = project(Math.cos(a0) * refRadius, 0, Math.sin(a0) * refRadius, cx, cy, focal);
        const p1 = project(Math.cos(a1) * refRadius, 0, Math.sin(a1) * refRadius, cx, cy, focal);
        if (!p0 || !p1) continue;
        const avgZ = (p0.z + p1.z) * 0.5;
        drawQueue.push({
            z: avgZ,
            draw: () => {
                const alpha = scene.mode === "idle" ? 0.34 : 0.14;
                ctx.strokeStyle = `rgba(137, 207, 240, ${alpha})`;
                ctx.lineWidth = scene.mode === "idle" ? 1.4 : 0.9;
                ctx.beginPath();
                ctx.moveTo(p0.x, p0.y);
                ctx.lineTo(p1.x, p1.y);
                ctx.stroke();
            }
        });
    }

    // 3. Sun at the origin
    const sunProj = project(0, 0, 0, cx, cy, focal);
    if (sunProj) {
        drawQueue.push({
            z: sunProj.z,
            draw: () => drawSun(sunProj, nowSec)
        });
    }

    // 4. Earth and optional luminous spiral
    let earthWorld;
    if (scene.mode === "idle") {
        earthWorld = {
            x: Math.cos(scene.idleAngle) * refRadius,
            y: 0,
            z: Math.sin(scene.idleAngle) * refRadius
        };
    } else {
        const total = scene.targetOrbits;
        const shown = scene.displayedOrbits;
        const metrics = getSpiralMetrics(total);

        if (shown > 0.002) {
            const segsPerOrbit = Math.max(40, Math.min(72, Math.round(2400 / Math.max(1, total))));
            const totalSegs = Math.max(1, Math.ceil(shown * segsPerOrbit));
            const dt = shown / totalSegs;

            for (let i = 0; i < totalSegs; i += 1) {
                const t0 = i * dt;
                const t1 = Math.min(shown, (i + 1) * dt);
                const w0 = spiralPoint(t0, total, metrics);
                const w1 = spiralPoint(t1, total, metrics);
                const p0 = project(w0.x, w0.y, w0.z, cx, cy, focal);
                const p1 = project(w1.x, w1.y, w1.z, cx, cy, focal);
                if (!p0 || !p1) continue;

                const rgb = decadeColorAt((t0 + t1) * 0.5);
                const headFactor = (i + 1) / totalSegs;
                const alpha = 0.28 + headFactor * 0.68;
                const width = Math.max(1.1, (1.1 + headFactor * 1.9) * Math.min(1.4, p1.scale / 85));
                const avgZ = (p0.z + p1.z) * 0.5;

                drawQueue.push({
                    z: avgZ,
                    draw: () => {
                        ctx.strokeStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha.toFixed(2)})`;
                        ctx.lineWidth = width;
                        ctx.lineCap = "butt";
                        ctx.beginPath();
                        ctx.moveTo(p0.x, p0.y);
                        ctx.lineTo(p1.x, p1.y);
                        ctx.stroke();
                    }
                });
            }

            // Birth beacon at orbit 0
            const birthW = spiralPoint(0, total, metrics);
            const birthP = project(birthW.x, birthW.y, birthW.z, cx, cy, focal);
            if (birthP) {
                drawQueue.push({
                    z: birthP.z,
                    draw: () => {
                        const br = Math.max(3, 0.048 * birthP.scale);
                        ctx.fillStyle = "rgba(137, 207, 240, 0.92)";
                        ctx.beginPath();
                        ctx.arc(birthP.x, birthP.y, br, 0, Math.PI * 2);
                        ctx.fill();
                        ctx.font = "500 11px 'Space Grotesk', system-ui, sans-serif";
                        ctx.fillStyle = "rgba(184, 224, 248, 0.85)";
                        ctx.fillText("Birth", birthP.x + br + 5, birthP.y + 4);
                    }
                });
            }

            // Decade markers along the spiral (10, 20, 30...)
            const maxDecade = Math.floor(shown / 10);
            for (let d = 1; d <= maxDecade; d += 1) {
                const yearMark = d * 10;
                const mw = spiralPoint(yearMark, total, metrics);
                const mp = project(mw.x, mw.y, mw.z, cx, cy, focal);
                if (!mp) continue;
                const rgb = decadeColorAt(yearMark);
                drawQueue.push({
                    z: mp.z,
                    draw: () => {
                        const mr = Math.max(2.6, 0.04 * mp.scale);
                        ctx.fillStyle = `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
                        ctx.beginPath();
                        ctx.arc(mp.x, mp.y, mr, 0, Math.PI * 2);
                        ctx.fill();
                    }
                });
            }
        }

        earthWorld = spiralPoint(shown, total, metrics);
    }

    const earthProj = project(earthWorld.x, earthWorld.y, earthWorld.z, cx, cy, focal);
    if (earthProj) {
        drawQueue.push({
            z: earthProj.z,
            draw: () => drawEarth(earthWorld, earthProj, scene.spinAngle)
        });
    }

    // Painter's algorithm: sort far-to-near so Earth passes behind and in front of the Sun
    drawQueue.sort((a, b) => b.z - a.z);
    for (let i = 0; i < drawQueue.length; i += 1) {
        drawQueue[i].draw();
    }
}

function tick(nowMs) {
    rafId = 0;
    if (document.hidden || prefersReducedMotion || !ctx) return;

    const dt = lastFrameTime ? Math.min(0.05, (nowMs - lastFrameTime) * 0.001) : 0.016;
    lastFrameTime = nowMs;

    if (scene.mode === "idle") {
        scene.idleAngle += dt * 0.34;
        scene.spinAngle += dt * 0.75;
        scene.camYaw += dt * 0.06;
    } else if (scene.mode === "animating") {
        const elapsed = nowMs - scene.animStart;
        const progress = Math.min(1, elapsed / SPIRAL_DURATION_MS);
        const eased = easeInOutCubic(progress);

        scene.displayedOrbits = eased * scene.targetOrbits;
        scene.spinAngle += dt * (2.6 + (1 - progress) * 2.2);

        const lerpRate = 1 - Math.exp(-dt * 3.8);
        scene.camDist += (scene.targetDist - scene.camDist) * lerpRate;
        scene.camPitch += (scene.targetPitch - scene.camPitch) * lerpRate;
        scene.camYaw += (scene.targetYaw - scene.camYaw) * lerpRate;

        const liveYears = progress >= 1
            ? scene.ageDetails.years
            : Math.min(scene.ageDetails.years, Math.floor(scene.displayedOrbits + 0.001));
        updateHeroAge(liveYears);

        if (progress >= 1) {
            scene.mode = "settled";
            scene.displayedOrbits = scene.targetOrbits;
            readoutEl.classList.add("is-complete");
        }
    } else if (scene.mode === "settled") {
        scene.spinAngle += dt * 0.55;
        scene.camYaw += dt * 0.05;
        const lerpRate = 1 - Math.exp(-dt * 4);
        scene.camDist += (scene.targetDist - scene.camDist) * lerpRate;
        scene.camPitch += (scene.targetPitch - scene.camPitch) * lerpRate;
    }

    drawScene(nowMs);
    rafId = window.requestAnimationFrame(tick);
}

function startLoop() {
    if (!ctx || prefersReducedMotion || document.hidden || rafId) return;
    lastFrameTime = performance.now();
    rafId = window.requestAnimationFrame(tick);
}

function stopLoop() {
    if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
    }
}

function resizeCanvas() {
    if (!ctx) return;
    viewWidth = window.innerWidth;
    viewHeight = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(viewWidth * dpr);
    canvas.height = Math.round(viewHeight * dpr);
    canvas.style.width = `${viewWidth}px`;
    canvas.style.height = `${viewHeight}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (scene.mode !== "idle" && scene.ageDetails) {
        const metrics = getSpiralMetrics(scene.targetOrbits);
        scene.targetDist = computeFittedDistance(metrics.outerRadius, metrics.heightSpan);
        if (scene.mode === "settled") {
            scene.camDist = scene.targetDist;
        }
    }

    drawScene(performance.now());
}

function handleVisibilityChange() {
    if (document.hidden) {
        pausedAt = performance.now();
        stopLoop();
        return;
    }
    if (scene.mode === "animating" && pausedAt) {
        scene.animStart += performance.now() - pausedAt;
    }
    pausedAt = 0;
    startLoop();
}

function handleMotionChange(event) {
    prefersReducedMotion = event.matches;
    if (prefersReducedMotion) {
        stopLoop();
        if (scene.mode === "animating" && scene.ageDetails) {
            scene.mode = "settled";
            scene.displayedOrbits = scene.targetOrbits;
            scene.camDist = scene.targetDist;
            scene.camPitch = scene.targetPitch;
            scene.camYaw = scene.targetYaw;
            updateHeroAge(scene.ageDetails.years);
            readoutEl.classList.add("is-complete");
        }
        drawScene(performance.now());
    } else {
        startLoop();
    }
}

formEl.addEventListener("submit", calculateAge);
window.addEventListener("resize", resizeCanvas);
document.addEventListener("visibilitychange", handleVisibilityChange);
if (reducedMotionQuery && typeof reducedMotionQuery.addEventListener === "function") {
    reducedMotionQuery.addEventListener("change", handleMotionChange);
}

resizeCanvas();
startLoop();
