// Super Kitties — Kitty Rescue
// 1- or 2-player canvas game. Pick a hero, chase the wandering kittens, save them all.
import { ARROW_CONTROLS, CHARACTERS, createGameplayClock, expireMoonlightPower, GAMEPLAY_TIMING, rescueKittensInRadius, selectCharacter, WASD_CONTROLS, type Character, type Controls } from "./gameplay";
import { addLifetimeRescues, LIFETIME_RESCUES_INK, LIFETIME_RESCUES_Y, readLifetimeRescues } from "./extras/lifetimeRescues";
import { awardFirstKittenSticker, FIRST_KITTEN_STICKER_DURATION_MS, FIRST_KITTEN_STICKER_INK, FIRST_KITTEN_STICKER_MESSAGE, FIRST_KITTEN_STICKER_TEXT } from "./extras/firstKittenSticker";
import { createPauseController } from "./game/pause";
import { resetLiveScore } from "./liveScore";
import { handleGuideKey } from "./keyboardGuide";
import { getSelectionMovementHint } from "./selectionMovementHint";
import { getHeroPowerDescriptionById } from "./heroPowerDescription";
import { chooseRandomAvailableHero } from "./randomHeroSelection";
import { RandomHeroUndo } from "./randomHeroUndo";
import { readPlayerCountPreference, writePlayerCountPreference } from "./playerCountPreference";
import { initialHeroSelectionIndex, readHeroSelectionPreference, writeHeroSelectionPreference } from "./heroSelectionPreference";
import { readSoundMutedPreference, writeSoundMutedPreference, shouldToggleMute, type SoundController } from "./soundPreference";
import { adjustAudioVolume, readAudioVolumeLevels, writeAudioVolumeLevels, type AudioChannel } from "./audioVolumePreference";
import { subscribeToMotionPreference, type MotionPreference } from "./reducedMotion";
import { createLowFlashPreference } from "./lowFlash";
import { createHighContrastPreference } from "./highContrast";
import { PLAYER_MARKERS, placePlayerMarker } from "./playerMarker";
import { computeLayout } from "./layout";
import { readHelpPreference, writeHelpPreference, shouldToggleHelp } from "./helpPreference";
import { countKittens } from "./game/kittenCounts";
import { advanceLastKittenCue, createLastKittenCueState, type CueDirection } from "./game/lastKittenCue";
import { isKittenNameVisible, KITTEN_NAMES } from "./extras/kittenNames";
import { formatLevelBanner } from "./extras/levelNames";
import { BUBBLE_EDGE, BUBBLE_FILL, getHeroSpeechBubble, isHeroSpeechVisible, separateHeroSpeechBubbles } from "./extras/heroSpeech";
import { advanceKittenSpeech, createKittenSpeechState, KITTEN_SPEECH_EDGE, KITTEN_SPEECH_FILL, KITTEN_SPEECH_INK } from "./game/kittenSpeech";
import { advanceBossSpeech, BUBBLE_EDGE as BOSS_BUBBLE_EDGE, BUBBLE_FILL as BOSS_BUBBLE_FILL, BUBBLE_FONT_SIZE, BUBBLE_INK, createBossSpeechState, type BossSpeechState } from "./extras/bossSpeech";
import { LINE_INK, TITLE_GREETING_Y, getTitleGreeting } from "./extras/titleGreeting";
import { drawTitleTip, getTitleTip } from "./extras/titleTip";
import { getTitleLetterBaselines } from "./extras/titleLetterHop";
import { CAPE_COLOURS, getCapeColour, nextCapeColourIndex, readCapeColourIndex, writeCapeColourIndex, type DressUpPlayer } from "./extras/capeColour";
import { drawHeroHat, HATS, nextHatIndex, readHatIndex, writeHatIndex } from "./extras/heroHat";
import { advancePawPrints, createPawPrintState, getVisiblePawPrints, PAW_PRINT_LIFETIME_MS, PAW_PRINT_SIZE, type PawPrintState } from "./extras/pawPrints";
import { PAW_PRINT_DRESS_UP_STORAGE_KEY, resolvePawPrintCape } from "./extras/pawPrintCape";
import { isTopScoresPictureKey, SAVED_TEXT, TOP_SCORES_HINT, TOP_SCORES_HINT_Y, saveTopScoresPicture, shouldSaveTopScoresPicture } from "./extras/saveTopScoresPicture";
import { SAVE_PICTURE_KEY, SAVED_TEXT as PAUSED_PICTURE_SAVED_TEXT, savePausedPicture, shouldSavePausedPicture } from "./extras/savePausedPicture";
import { HERO_PICTURE_HINT, HERO_PICTURE_HINT_Y, isSaveHeroPictureKey, saveHeroPicture, SAVED_TEXT as HERO_PICTURE_SAVED_TEXT } from "./extras/saveHeroPicture";
import { createHoldPauseView, HOLD_PAUSE_VIEW_HINT, HOLD_PAUSE_VIEW_HINT_FONT_SIZE, HOLD_PAUSE_VIEW_HINT_INK, HOLD_PAUSE_VIEW_HINT_Y } from "./extras/holdPauseView";
import { awardTwoHeroSticker, TWO_HERO_STICKER_DURATION_MS, TWO_HERO_STICKER_INK, TWO_HERO_STICKER_MESSAGE } from "./extras/twoHeroSticker";
import { ALL_HEROES_STICKER_DURATION_MS, ALL_HEROES_STICKER_INK, ALL_HEROES_STICKER_MESSAGE, recordPlayedHeroes } from "./extras/allHeroesSticker";
import { drawStickerAlbum, readEarnedStickers, type StorageLike } from "./extras/stickerAlbum";

const canvas = document.getElementById("game") as HTMLCanvasElement;
const app = document.getElementById("app")!;
const scoreEl = document.getElementById("score")!;
const lastKittenStatus = document.getElementById("last-kitten-status")!;
function resetCurrentLiveScore(): void {
  resetLiveScore({
    get score() { return score; },
    set score(value: number) { score = value; },
    header: scoreEl,
  });
}
const kittenCountsEl = document.getElementById("kitten-counts")!;
const soundIndicator = document.getElementById("sound-indicator")!;
const unpausedDocumentTitle = document.title;
let gameplayHelpVisible = readHelpPreference().visible;
const gameplayHelp = document.getElementById("help")!;
let cursorHideTimer: ReturnType<typeof setTimeout> | null = null;
let cursorWasActive = false;
function clearCursorHideTimer(): void {
  if (cursorHideTimer !== null) clearTimeout(cursorHideTimer);
  cursorHideTimer = null;
}
function syncCanvasCursor(): void {
  const active = state === "playing" && !pauseController.paused;
  if (active === cursorWasActive) return;
  cursorWasActive = active;
  clearCursorHideTimer();
  canvas.style.cursor = "default";
  if (active) cursorHideTimer = setTimeout(() => { canvas.style.cursor = "none"; cursorHideTimer = null; }, 2000);
}
canvas.addEventListener("mousemove", () => {
  canvas.style.cursor = "default";
  clearCursorHideTimer();
  if (state === "playing" && !pauseController.paused) {
    cursorHideTimer = setTimeout(() => { canvas.style.cursor = "none"; cursorHideTimer = null; }, 2000);
  }
});
function updateResponsiveLayout(): void {
  const narrow = innerWidth < 701;
  const help = gameplayHelp;
  const titleBand = document.getElementById("small-title")!;
  const statusBand = document.getElementById("small-status")!;
  const countsBand = kittenCountsEl;
  const firstRowBottom = Math.ceil(Math.max(document.getElementById("hud")!.getBoundingClientRect().bottom, document.getElementById("sound-indicator")!.getBoundingClientRect().bottom));
  const countsTop = firstRowBottom + 4;
  countsBand.style.top = `${countsTop}px`;
  const countsBottom = countsTop + (countsBand.hidden ? 0 : (countsBand.getBoundingClientRect().height || 25));
  const titleTop = Math.max(firstRowBottom + 4, countsBottom + 4);
  const titleHeight = titleBand.getBoundingClientRect().height || 16;
  const statusTop = titleTop + titleHeight + 2;
  const above = narrow ? statusTop + (statusBand.getBoundingClientRect().height || 16) + 8 : countsBand.hidden ? 44 : countsBottom + 8;
  const helpTop = help.hidden ? innerHeight - 34 : help.getBoundingClientRect().top;
  const below = Math.ceil(innerHeight - helpTop + 8);
  const r = computeLayout({ viewportWidth: innerWidth, viewportHeight: innerHeight, canvasWidth: canvas.width, canvasHeight: canvas.height, spaceAbove: above, spaceBelow: below, desktopThreshold: 700 });
  app.style.inset = `${above}px 0 ${below}px`;
  if (narrow) { document.documentElement.style.setProperty("--header-top", `${titleTop}px`); document.documentElement.style.setProperty("--status-top", `${statusTop}px`); }
  canvas.style.width = `${r.canvasCssWidth}px`;
  canvas.style.height = `${r.canvasCssHeight}px`;
}
gameplayHelp.hidden = false;
function syncGameplayHelpVisibility(): void {
  const gameplayScreen = state === "playing" || state === "intermission";
  const nextHidden = gameplayScreen && !pauseController.paused && !gameplayHelpVisible;
  if (gameplayHelp.hidden !== nextHidden) {
    gameplayHelp.hidden = nextHidden;
    updateResponsiveLayout();
  }
}
window.addEventListener("resize", updateResponsiveLayout);
window.addEventListener("orientationchange", updateResponsiveLayout);
window.addEventListener("resize", () => requestAnimationFrame(updateResponsiveLayout));
updateResponsiveLayout();
let ctx = canvas.getContext("2d")!;
let pauseOverlay = false;
let pauseCountdown: number | null = null;
const gameplayClock = createGameplayClock(() => performance.now());
let motionPreference: MotionPreference = "full";
subscribeToMotionPreference(preference => { motionPreference = preference; });
const pauseController = createPauseController({
  onRestart: () => { startGame(true); },
  onReturnToTitle: () => {
    cancelPendingScoreEntry();
    stopBeamSound();
    for (const p of players) endPower(p);
    pauseController.reset();
    keys.clear();
    justPressed.clear();
    scoreEntry = null;
    resetCurrentLiveScore();
    resumeThemeMusic();
    enterModeSelect();
    syncGameplayHelpVisibility();
  },
  onBlur: () => { keys.clear(); justPressed.clear(); },
  onCountdown: (digit) => { pauseCountdown = digit; },
  onChange: (paused) => {
  pauseOverlay = paused;
  gameplayClock.setPaused(paused);
  document.title = paused ? `Paused — ${unpausedDocumentTitle}` : unpausedDocumentTitle;
  syncGameplayHelpVisibility();
  syncCanvasCursor();
  },
});
const pauseView = createHoldPauseView();
function gameplayNow(): number { return gameplayClock.now(); }

const W = canvas.width;
const H = canvas.height;
const TILE = 64;

function selectTitlePlayerCount(playerCount: 1 | 2): void {
  modeSelectIdx = playerCount === 1 ? 0 : 1;
  mode = playerCount;
  writePlayerCountPreference(mode);
  state = "character-select";
  charSelectingPlayer = 0;
  const heroIds = CHARACTERS.map((hero) => hero.id);
  charSelectIdx = initialHeroSelectionIndex(heroIds, readHeroSelectionPreference(safeHeroStorage(), 1, heroIds));
  randomUndo.clear();
  p1Char = null;
  p2Char = null;
  p1CapeIndex = readCapeColourIndex(safeCapeStorage(), 1);
  p2CapeIndex = readCapeColourIndex(safeCapeStorage(), 2);
  p1HatIndex = readHatIndex(1, safeHeroStorage() ?? undefined);
  p2HatIndex = readHatIndex(2, safeHeroStorage() ?? undefined);
}

function titleCardAt(clientX: number, clientY: number): 1 | 2 | null {
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0 || clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return null;
  const x = (clientX - rect.left) * W / rect.width;
  const y = (clientY - rect.top) * H / rect.height;
  const cy = H / 2 + 40;
  if (y < cy - 50 || y > cy + 50) return null;
  if (x >= W * 0.3 - 130 && x <= W * 0.3 + 130) return 1;
  if (x >= W * 0.7 - 130 && x <= W * 0.7 + 130) return 2;
  return null;
}

function handleTitleCardPointer(clientX: number, clientY: number): void {
  if (state !== "mode-select" || guideOpen) return;
  const playerCount = titleCardAt(clientX, clientY);
  if (playerCount === null) return;
  modeSelectIdx = playerCount === 1 ? 0 : 1;
  if (!muted) ensureThemeMusic();
  selectTitlePlayerCount(playerCount);
}

canvas.addEventListener("click", (event: MouseEvent) => {
  if (event.button !== 0) return;
  if (state === "playing") {
    pauseController.handlePointerActivation();
    return;
  }
  handleTitleCardPointer(event.clientX, event.clientY);
});
canvas.addEventListener("pointerdown", (event: PointerEvent) => {
  if (event.isPrimary && event.pointerType === "touch" && state === "playing") {
    pauseController.handlePointerActivation();
  }
});
canvas.addEventListener("touchstart", (event: TouchEvent) => {
  if (event.touches.length > 1 || event.changedTouches.length > 1) return;
  const touch = event.changedTouches[0] ?? event.touches[0];
  if (!touch) return;
  handleTitleCardPointer(touch.clientX, touch.clientY);
}, { passive: true });
canvas.addEventListener("touchend", () => {
  if (themeMusic?.paused && !muted) ensureThemeMusic();
}, { passive: true });

// --- Types ---------------------------------------------------------------

type Vec = { x: number; y: number };
type GameState =
  | "mode-select"
  | "character-select"
  | "playing"
  | "intermission"
  | "score-entry";

type Kitten = Vec & {
  id: number;
  vx: number;
  vy: number;
  color: string;
  saved: boolean;
  wiggle: number;
  wanderTimer: number;
  held: boolean;
  // Performance.now() ms when this kitten started counting down for points.
  spawnTime: number;
};

type Hero = Vec & {
  vx: number;
  vy: number;
  facing: 1 | -1;
  bounce: number;
  character: Character;
  controls: Controls;
  label: string;
  lockedTarget: Kitten | null;
  activePower: ActivePower | null;
  // Looping audio that plays for the duration of the active power.
  powerLoop: HTMLAudioElement | null;
};

// Power-ups -- each character has a unique ability triggered by picking up
// the glowing item that spawns every 30 seconds.

type TrailPoint = Vec & { time: number };
type ClawSwipe = { x: number; y: number; startTime: number; lifetime: number };
type BossKind = "burglar" | "puppy";

type Boss = Vec & {
  kind: BossKind;
  vx: number;
  vy: number;
  // Steered toward each frame so direction changes blend instead of snap.
  targetVx: number;
  targetVy: number;
  bob: number;
  facing: 1 | -1;
  hitsTaken: number;
  invulnUntil: number;
  caught: boolean;
  wanderTimer: number;
  // Cumulative wheel rotation for the puppy carriage render.
  wheelAngle: number;
  // Score timing: when the boss appeared, and total ms paused in i-frames.
  spawnTime: number;
  totalInvulnTime: number;
  // After bumping a wall the boss clips through buildings and gains 1.5x
  // speed until this timestamp.
  wallClipUntil: number;
};

type Pig = Vec & {
  vx: number;
  vy: number;
  wanderTimer: number;
  bob: number;
  // Performance.now() ms when this pig should oink next.
  nextOinkAt: number;
};

type BitsyTrailPower = {
  kind: "bitsy-trail";
  endsAt: number;
  trail: TrailPoint[];
};
type GinnyClawsPower = {
  kind: "ginny-claws";
  endsAt: number;
  nextClawAt: number;
  clawsRemaining: number;
  swipes: ClawSwipe[];
};
type BuddyGrowPower = {
  kind: "buddy-grow";
  endsAt: number;
};
type SparksPigsPower = {
  kind: "sparks-pigs";
  endsAt: number;
  pigs: Pig[];
};
type ActivePower =
  | { kind: "moonlight"; endsAt: number }
  | BitsyTrailPower
  | GinnyClawsPower
  | BuddyGrowPower
  | SparksPigsPower;

type PowerUp = Vec & { spawnTime: number };

type Particle = Vec & {
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  rot: number;
  vrot: number;
  scale: number;
  kind: "heart" | "star" | "sparkle";
  color: string;
};

// --- Characters ----------------------------------------------------------

// --- State ---------------------------------------------------------------

let state: GameState = "mode-select";
let playStartedAt = 0;
let currentTitleTip = getTitleTip(safeTitleTipStorage());
let titleVisibleAt = performance.now();
const lowFlash = createLowFlashPreference();
const highContrast = createHighContrastPreference();
let headerFeedback = "";
let headerFeedbackUntil = 0;
// This timer spans games, but advances only while a level is actively running.
let activeLevelPlayMs = 0;
const PAW_STRETCH_INTERVAL_MS = 30 * 60 * 1000;
const PAW_STRETCH_DURATION_MS = 5 * 1000;
let lastHeaderRenderAt: number | null = null;
type HeaderMessage = { text: string; duration: number; look: { ink?: string; size?: string } };
let shownHeaderMessage: HeaderMessage | null = null;
let queuedHeaderFeedback: HeaderMessage[] = [];
const COMPLETED_GAME_MESSAGE = "Every kitten is home.";
function clearCompletedGameMessage(): void {
  queuedHeaderFeedback = queuedHeaderFeedback.filter((message) => message.text !== COMPLETED_GAME_MESSAGE);
  if (shownHeaderMessage?.text !== COMPLETED_GAME_MESSAGE) return;
  shownHeaderMessage = null;
  headerFeedback = "";
  headerFeedbackUntil = 0;
}
function clearBossReminderFeedback(): void {
  queuedHeaderFeedback = queuedHeaderFeedback.filter((message) => !message.text.startsWith("Now catch "));
  if (!shownHeaderMessage?.text.startsWith("Now catch ")) return;
  shownHeaderMessage = null;
  headerFeedback = "";
  headerFeedbackUntil = 0;
}
/** Pictures and stickers wait for their turn. */
function queueHeaderFeedback(text: string, duration: number, look: HeaderMessage["look"] = {}): void {
  if (text === "Picture saved to this device" &&
      (shownHeaderMessage?.text === text || queuedHeaderFeedback.some((message) => message.text === text))) return;
  queuedHeaderFeedback.push({ text, duration, look });
}
/** Queue one announcement for each complete hundred crossed by a rescue operation. */
function recordLifetimeRescues(amount: number): void {
  const before = readLifetimeRescues(safeLifetimeRescueStorage());
  const after = addLifetimeRescues(amount, safeLifetimeRescueStorage());
  const firstMilestone = Math.floor(before / 100) + 1;
  const lastMilestone = Math.floor(after / 100);
  for (let milestone = firstMilestone; milestone <= lastMilestone; milestone++) {
    queueHeaderFeedback(`${milestone * 100} kittens are home!`, 4000);
  }
}
/** Settings answer at once. A message they interrupt comes back for the rest of its time. */
function showSettingFeedback(text: string, duration: number): void {
  const now = performance.now();
  if (shownHeaderMessage && now < headerFeedbackUntil) queuedHeaderFeedback.unshift({ ...shownHeaderMessage, duration: headerFeedbackUntil - now });
  shownHeaderMessage = null;
  headerFeedback = text;
  headerFeedbackUntil = now + duration;
}
let muted = readSoundMutedPreference();
let volumeLevels = readAudioVolumeLevels();
let volumeFeedback = "";
let volumeFeedbackUntil = 0;
const soundController: SoundController = {
  get muted() { return muted; },
  setMuted(value) {
    muted = value;
    writeSoundMutedPreference(value);
    soundIndicator.textContent = value ? "Sound Off · M" : "Sound On · M";
    for (const media of activeMedia) media.muted = value;
    if (audioCtx && effectsGain) {
      effectsGain.gain.setTargetAtTime(value ? 0 : volumeLevels.effects / 100, audioCtx.currentTime, 0.02);
    }
  },
  toggle() { this.setMuted(!muted); return muted; },
};
const activeMedia = new Set<HTMLAudioElement>();
const mediaSourceLevels = new WeakMap<HTMLAudioElement, { channel: AudioChannel; level: number }>();
function trackMedia(media: HTMLAudioElement): void {
  activeMedia.add(media);
  media.addEventListener("ended", () => activeMedia.delete(media), { once: true });
  media.addEventListener("error", () => activeMedia.delete(media), { once: true });
}
soundIndicator.textContent = muted ? "Sound Off · M" : "Sound On · M";
let mode: 1 | 2 = 1;
let modeSelectIdx: 0 | 1 = readPlayerCountPreference() === 1 ? 0 : 1;
let guideOpen = false;
let pickerGuideOpen = false;
let charSelectIdx = 0;
let charSelectingPlayer = 0;
const randomUndo = new RandomHeroUndo();
let p1Char: Character | null = null;
let p2Char: Character | null = null;
let p1CapeIndex = 0;
let p2CapeIndex = 0;
let p1HatIndex = 0;
let p2HatIndex = 0;

const players: Hero[] = [];
let pawPrintState: PawPrintState = createPawPrintState();
const kittens: Kitten[] = [];
let lastRescuedKittenName: string | null = null;
let lastKittenCue = createLastKittenCueState();
let lastAnnouncedCueDirection: CueDirection | null = null;
let pendingCueDirection: CueDirection | null = null;
let lastCueAnnouncementAt = Number.NEGATIVE_INFINITY;
let kittenSpeech = createKittenSpeechState();
let nextKittenId = 1;
const particles: Particle[] = [];

// Levels alternate day -> night. Level 1 is day, level 2 is night, etc.
let level = 1;
let isNight = false;
let levelBannerUntil = 0;
let boss: Boss | null = null;
let bossReminderQueued = false;
let bossSpeech: BossSpeechState = createBossSpeechState();
const BOSS_RADIUS = 26;
const BOSS_BASE_SPEED = 2.4;
const BOSS_INVULN_MS = 5_000;
const BOSS_HITS_TO_CATCH = 3;

// Total levels per game (alternating day/night).
const MAX_LEVELS = 7;

// Scoring — generous numbers so end-of-game totals feel meaningful.
const KITTEN_BASE_POINTS = 5_000;
const KITTEN_DECAY_PER_SEC = 200;
const KITTEN_MIN_POINTS = 500;
const BOSS_POINTS_MULTIPLIER = 3;
const BOSS_BASE_POINTS = KITTEN_BASE_POINTS * BOSS_POINTS_MULTIPLIER;
const BOSS_DECAY_PER_SEC = KITTEN_DECAY_PER_SEC * BOSS_POINTS_MULTIPLIER;
const BOSS_MIN_POINTS = KITTEN_MIN_POINTS * BOSS_POINTS_MULTIPLIER;

// Intermission between levels — pause + brief banner before next level starts.
const INTERMISSION_MS = 2500;
let intermissionEndsAt = 0;
let intermissionTimer: ReturnType<typeof setTimeout> | null = null;
let lastLevelScored = 0;

// Floating "+points" callouts so kids see what each catch was worth.
type FloatingScore = Vec & { amount: number; life: number; maxLife: number };
const floatingScores: FloatingScore[] = [];

// Score-entry state for end of game.
type ScoreEntryState = {
  letters: [string, string, string];
  cursorPos: 0 | 1 | 2;
  finalScore: number;
  isHighScore: boolean;
  submitted: boolean;
  submittedPosition: number | null;
};
let scoreEntry: ScoreEntryState | null = null;
let scoreEntryTimer: ReturnType<typeof setTimeout> | null = null;

function cancelPendingScoreEntry(): void {
  if (scoreEntryTimer === null) return;
  clearTimeout(scoreEntryTimer);
  scoreEntryTimer = null;
}

type ScoreboardEntry = { name: string; score: number; date: string };
type Scoreboard = { p1: ScoreboardEntry[]; p2: ScoreboardEntry[] };
const SCOREBOARD_KEY = "goodcat.scoreboard.v1";
const SCORE_ENTRY_INITIALS_KEY = "goodcat.score-entry-initials.v1";
const SCOREBOARD_LIMIT = 10;

const powerUps: PowerUp[] = [];
let nextPowerUpSpawnTime = 0;
const POWERUP_INTERVAL_MS = GAMEPLAY_TIMING.powerUpIntervalMs;
// Testing: spawn the first orb immediately so we don't wait between iterations.
const POWERUP_FIRST_DELAY_MS = GAMEPLAY_TIMING.powerUpFirstDelayMs;
const POWERUP_PICKUP_RADIUS = 26;
// 2P mode gets twice as many simultaneous orbs and twice the spawn frequency.
function powerUpCap(): number {
  return mode === 2 ? 2 : 1;
}
function powerUpIntervalMs(): number {
  return mode === 2 ? POWERUP_INTERVAL_MS / 2 : POWERUP_INTERVAL_MS;
}

// Power-up durations / parameters per character.
const BITSY_DURATION_MS = 8_000;
const BITSY_TRAIL_LIFETIME_MS = 1500;
const GINNY_CLAWS_TOTAL = 6;
const GINNY_CLAWS_INTERVAL_MS = 1500;
const GINNY_CLAW_LIFETIME_MS = 2000;
const GINNY_CLAW_RADIUS = 288; // 3x bigger reach + 20%
const BUDDY_DURATION_MS = 10_000;
const BUDDY_SCALE = 2.5;
// Match the visible blitzball radius so the hitbox feels right.
const BUDDY_CATCH_RADIUS = 92;
const SPARKS_DURATION_MS = 20_000;
const SPARKS_PIG_COUNT = 5;

const KITTEN_COLORS = ["#fff4d6", "#cdb6ff", "#b6f0ff", "#ffd6e8", "#d6ffc7", "#ffe0a3"];
const PARTICLE_COLORS = ["#ff7ab8", "#ffb3d9", "#ffd166", "#fff3a3", "#b39dff", "#a8e6ff"];

let score = 0;
let announcedNewBestScore = false;

// --- City map ------------------------------------------------------------

const COLS = Math.floor(W / TILE);
const ROWS = Math.floor(H / TILE);
const map: number[][] = [];

function buildCity(): void {
  map.length = 0;
  for (let r = 0; r < ROWS; r++) {
    const row: number[] = [];
    for (let c = 0; c < COLS; c++) row.push(0);
    map.push(row);
  }
  const hPaths = [2, 7];
  for (const r of hPaths) for (let c = 0; c < COLS; c++) map[r][c] = 2;
  const vPaths = [3, 11];
  for (const c of vPaths) for (let r = 0; r < ROWS; r++) map[r][c] = 2;
  const blockSpots: Vec[] = [
    { x: 1, y: 0 }, { x: 6, y: 0 }, { x: 9, y: 0 }, { x: 13, y: 0 },
    { x: 0, y: 4 }, { x: 5, y: 4 }, { x: 8, y: 4 }, { x: 13, y: 4 },
    { x: 1, y: 9 }, { x: 5, y: 9 }, { x: 9, y: 9 }, { x: 13, y: 9 },
  ];
  for (const b of blockSpots) {
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        const r = b.y + dy;
        const c = b.x + dx;
        if (r >= 0 && r < ROWS && c >= 0 && c < COLS && map[r][c] === 0) {
          map[r][c] = 1;
        }
      }
    }
  }
}

function tileAt(x: number, y: number): number {
  const c = Math.floor(x / TILE);
  const r = Math.floor(y / TILE);
  if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return 1;
  return map[r][c];
}
function isBlocked(x: number, y: number): boolean {
  return tileAt(x, y) === 1;
}

function spawnKittens(): void {
  kittens.length = 0;
  const now = gameplayNow();
  const targets = 6;
  let placed = 0;
  let tries = 0;
  while (placed < targets && tries < 500) {
    tries++;
    const c = 1 + Math.floor(Math.random() * (COLS - 2));
    const r = 1 + Math.floor(Math.random() * (ROWS - 2));
    if (map[r][c] === 1) continue;
    const x = c * TILE + TILE / 2;
    const y = r * TILE + TILE / 2;
    if (players.some((p) => Math.hypot(p.x - x, p.y - y) < 140)) continue;
    if (kittens.some((k) => Math.hypot(k.x - x, k.y - y) < 110)) continue;
    kittens.push({
      id: nextKittenId++,
      x,
      y,
      vx: 0,
      vy: 0,
      color: KITTEN_COLORS[placed % KITTEN_COLORS.length],
      saved: false,
      wiggle: Math.random() * Math.PI * 2,
      wanderTimer: Math.random() * 60,
      held: false,
      spawnTime: now,
    });
    placed++;
  }
}

// --- Input ---------------------------------------------------------------

const keys = new Set<string>();
const justPressed = new Set<string>();
const GAME_KEYS = new Set([
  "arrowup", "arrowdown", "arrowleft", "arrowright",
  "w", "a", "s", "d",
  "enter", " ", "1", "2", "escape", "y",
]);
const volumeKeys = new Set(["j", "k", "u", "i"]);
window.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && /^[a-z]$/i.test(e.key)) return;
  // Every keydown, including repeated held-key events and shortcuts handled
  // below, counts as activity during active play.
  if (state === "playing" && !pauseController.paused && pauseController.countdown === null) pauseController.recordActivity();
  const target = e.target;
  const editing = state === "score-entry" || (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)));
  if (pickerGuideOpen) {
    const key = e.key.toLowerCase();
    if (!e.repeat && (key === "h" || key === "escape")) {
      pickerGuideOpen = false;
      keys.clear(); justPressed.clear();
      e.preventDefault();
      return;
    }
    // Keep picker/game controls inside the guide, while leaving browser keys
    // and the app's independent audio and accessibility shortcuts available.
    if (GAME_KEYS.has(key) || key === "x" || key === "r" || key === "l" || key === "h") e.preventDefault();
    return;
  }
  const preferenceScreen = state === "mode-select" ? "title" : state === "character-select" ? "picker" : pauseController.paused ? "paused" : state === "playing" ? "playing" : "other";
  const titleScores = titleScoreEntries();
  if (isTopScoresPictureKey(e) && (editing || state !== "mode-select" || guideOpen || titleScores.length === 0)) return;
  if (!editing && shouldSaveTopScoresPicture(e, state === "mode-select" && !guideOpen ? "title" : "other", titleScores.length > 0)) {
    saveTopScoresPicture({
      entries: titleScores,
      capture: captureTopScoresPicture,
      download: downloadPicture,
      onSaved: () => queueHeaderFeedback(SAVED_TEXT, 3000),
    });
    e.preventDefault(); return;
  }
  if (state === "character-select" && isSaveHeroPictureKey(e.key, e.repeat, e.ctrlKey, e.metaKey, e.altKey) && !editing) {
    const highlighted = CHARACTERS[charSelectIdx];
    const selectedCapeIndex = charSelectingPlayer === 0 ? p1CapeIndex : p2CapeIndex;
    const selectedHatIndex = charSelectingPlayer === 0 ? p1HatIndex : p2HatIndex;
    const dressedHero = getCapeColour(highlighted, selectedCapeIndex);
    queueHeaderFeedback(HERO_PICTURE_SAVED_TEXT, 3000);
    void saveHeroPicture({
      canvas,
      heroName: highlighted.name,
      drawHero: (pictureCtx) => {
        pictureCtx.save();
        pictureCtx.translate(canvas.width / 2, canvas.height / 2 + 30);
        pictureCtx.scale(2.4, 2.4);
        const previous = ctx;
        ctx = pictureCtx;
        try { drawHeroBody(dressedHero, 1); } finally { ctx = previous; }
        drawHeroHat(pictureCtx, highlighted, selectedHatIndex, 0, 0, 1);
        pictureCtx.restore();
      },
    });
    e.preventDefault(); return;
  }
  if (highContrast.toggle(preferenceScreen, e)) {
    showSettingFeedback(`High Contrast ${highContrast.enabled ? "On" : "Off"}`, 1800);
    if (state === "mode-select" && !muted) ensureThemeMusic();
    e.preventDefault(); return;
  }
  if (lowFlash.toggle(preferenceScreen, e)) {
    showSettingFeedback(`Low Flash ${lowFlash.enabled ? "On" : "Off"}`, 1800);
    if (state === "mode-select" && !muted) ensureThemeMusic();
    e.preventDefault(); return;
  }
  if (shouldToggleMute(e.key, e.repeat, editing)) {
    soundController.toggle();
    // A title M press is still a user gesture, so let it unlock the theme.
    if (state === "mode-select" && !muted) ensureThemeMusic();
    e.preventDefault();
    return;
  }
  const k = e.key.toLowerCase();
  // The level-cleared screen is a timed transition, not an active gameplay
  // pause. Keep pause controls and confirmation keys out of both the pause
  // controller and the held/just-pressed game input sets so they cannot leak
  // into the next level. Escape is handled below by the existing intermission
  // path and still returns to the title.
  if (state === "intermission" && (k === "r" || k === "t" || k === "p" || k === "c" || k === "enter")) {
    keys.delete(k);
    justPressed.delete(k);
    e.preventDefault();
    return;
  }
  if (!editing && shouldSavePausedPicture(e, pauseController.paused, state === "playing" && !pauseController.confirmingRestart && !pauseController.confirmingReturnToTitle && pauseController.countdown === null)) {
    const picture = document.createElement("canvas");
    picture.width = W;
    picture.height = H;
    const pictureContext = picture.getContext("2d");
    if (pictureContext) {
      const visibleContext = ctx;
      try { ctx = pictureContext; renderPlaying(); } finally { ctx = visibleContext; }
      const started = savePausedPicture({ canvas: picture, now: new Date(), createObjectURL: blob => URL.createObjectURL(blob), revokeObjectURL: url => URL.revokeObjectURL(url), download: (url, filename) => {
        const link = document.createElement("a"); link.href = url; link.download = filename; link.click();
      }});
      if (started) queueHeaderFeedback(PAUSED_PICTURE_SAVED_TEXT, 3000);
    }
    e.preventDefault(); return;
  }
  if (pauseView.handleKeyDown(e, state === "playing" && pauseController.paused && !pauseController.confirmingRestart && !pauseController.confirmingReturnToTitle && pauseController.countdown === null)) return;
  if (shouldToggleHelp({ key: e.key, repeat: e.repeat, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey, shiftKey: e.shiftKey, activePlay: state === "playing" && !pauseController.paused && pauseController.countdown === null })) {
    gameplayHelpVisible = !gameplayHelpVisible;
    syncGameplayHelpVisibility();
    writeHelpPreference({ visible: gameplayHelpVisible });
    e.preventDefault(); return;
  }
  if (volumeKeys.has(k)) {
    if (editing) return;
    if (!e.repeat && !volumeKeysHeld.has(k)) {
      volumeKeysHeld.add(k);
      const channel: AudioChannel = k === "j" || k === "k" ? "music" : "effects";
      if ((k === "k" || k === "i") && muted) soundController.setMuted(false);
      volumeLevels = adjustAudioVolume(volumeLevels, channel, k === "j" || k === "u" ? -10 : 10);
      writeAudioVolumeLevels(volumeLevels);
      updateAudioLevels();
      volumeFeedback = `${channel === "music" ? "Music" : "Effects"} ${volumeLevels[channel]}%`;
      volumeFeedbackUntil = performance.now() + 1400;
      showSettingFeedback(volumeFeedback, 1400);
    }
    if (state === "mode-select" && !muted) ensureThemeMusic();
    e.preventDefault(); return;
  }
  // The looping theme belongs to menus. Gameplay key presses must not load it.
  if (isThemeMusicMenuState() && !muted) ensureThemeMusic();
  if (state === "character-select" && k === "h" && !e.repeat && !editing) {
    pickerGuideOpen = true;
    keys.clear(); justPressed.clear(); e.preventDefault(); return;
  }
  if (guideOpen || state === "mode-select") {
    const guideResult = handleGuideKey({
      screen: guideOpen ? "guide" : "title",
      playerCount: mode,
      highlightedPlayerCount: modeSelectIdx === 0 ? 1 : 2,
    }, k, e.repeat);
    if (guideResult.action === "open" || guideResult.action === "close") {
      guideOpen = guideResult.action === "open";
      keys.clear(); justPressed.clear(); e.preventDefault(); return;
    }
    if (guideOpen) {
      // Keep game controls inside the guide without swallowing browser keys.
      if (GAME_KEYS.has(k) || k === "h") e.preventDefault();
      return;
    }
  }
  if (e.repeat) {
    if (GAME_KEYS.has(k)) e.preventDefault();
    return;
  }
  if (state === "character-select" && k === "x" && !editing && !e.ctrlKey && !e.metaKey && !e.altKey && charSelectingPlayer < mode) {
    const player = (charSelectingPlayer + 1) as DressUpPlayer;
    const currentIndex = player === 1 ? p1CapeIndex : p2CapeIndex;
    const index = e.shiftKey
      ? (currentIndex + CAPE_COLOURS.length) % (CAPE_COLOURS.length + 1)
      : nextCapeColourIndex(currentIndex);
    if (player === 1) p1CapeIndex = index; else p2CapeIndex = index;
    writeCapeColourIndex(safeCapeStorage(), player, index);
    e.preventDefault(); return;
  }
  if (k === "y" && (e.ctrlKey || e.metaKey || e.altKey || editing || state !== "character-select")) return;
  if (state === "character-select" && k === "y" && e.shiftKey) {
    e.preventDefault();
    if (charSelectingPlayer < mode) {
      if (!keys.has("y")) justPressed.add("y");
      keys.add("y");
      shiftedHatSelection = true;
    }
    return;
  }
  if (pauseController.paused && !pauseController.confirmingRestart && !pauseController.confirmingReturnToTitle && k !== "p" && k !== "c" && k !== "r" && k !== "t" && k !== "escape") {
    keys.delete(k);
    justPressed.delete(k);
    if (GAME_KEYS.has(k)) e.preventDefault();
    return;
  }
  if (state === "intermission" && k === "escape") pauseController.reset();
  if (pauseController.confirmingRestart || pauseController.confirmingReturnToTitle || (pauseController.paused && (k === "r" || k === "t" || k === "escape"))) { pauseController.handleKeyDown(e); return; }
  if (state === "playing") {
    pauseController.handleKeyDown(e);
  }
  if (pauseController.countdown !== null) { keys.delete(k); justPressed.delete(k); return; }
  if (!keys.has(k)) justPressed.add(k);
  keys.add(k);
  if (GAME_KEYS.has(k)) e.preventDefault();
});
const volumeKeysHeld = new Set<string>();
let shiftedHatSelection = false;
window.addEventListener("keyup", (e) => { keys.delete(e.key.toLowerCase()); volumeKeysHeld.delete(e.key.toLowerCase()); pauseView.handleKeyUp(e); pauseController.handleKeyUp(e); });
window.addEventListener("blur", () => {
  pauseView.clear();
  volumeKeysHeld.clear();
  if (state !== "playing" && state !== "intermission") return;
  pauseController.handleBlur();
});

function consumeJust(key: string): boolean {
  if (justPressed.has(key)) {
    justPressed.delete(key);
    return true;
  }
  return false;
}
function clearJust(): void {
  justPressed.clear();
}

function inputForControls(controls: Controls | readonly Controls[]): Vec {
  const controlSets: readonly Controls[] = Array.isArray(controls) ? controls : [controls as Controls];
  let dx = 0;
  let dy = 0;
  if (controlSets.some((c) => c.up.some((k) => keys.has(k)))) dy -= 1;
  if (controlSets.some((c) => c.down.some((k) => keys.has(k)))) dy += 1;
  if (controlSets.some((c) => c.left.some((k) => keys.has(k)))) dx -= 1;
  if (controlSets.some((c) => c.right.some((k) => keys.has(k)))) dx += 1;
  if (dx !== 0 && dy !== 0) {
    dx *= Math.SQRT1_2;
    dy *= Math.SQRT1_2;
  }
  return { x: dx, y: dy };
}

// --- Audio ---------------------------------------------------------------

const loadThemeSong = () => import("./assets/audio/game-intro-theme-song.mp3");
import bitsyPowerupUrl from "./assets/audio/bitsy-powerup.mp3";
import bitsySpeedUrl from "./assets/audio/bitsy-speed.mp3";
import ginnyPowerupUrl from "./assets/audio/ginny-powerup.mp3";
import ginnyClawsUrl from "./assets/audio/ginny-claws.mp3";
import buddyPowerupUrl from "./assets/audio/buddy-powerup.mp3";
import buddyBounceUrl from "./assets/audio/buddy-bounce.mp3";
import sparksPowerupUrl from "./assets/audio/sparks-powerup.mp3";
import pigOink1Url from "./assets/audio/sparks-pig-oink1.mp3";
import pigOink2Url from "./assets/audio/sparks-pig-oink2.mp3";
import pigSqueakUrl from "./assets/audio/pig-squeak.mp3";

const POWERUP_SOUND: Record<string, string> = {
  bitsy: bitsyPowerupUrl,
  ginny: ginnyPowerupUrl,
  buddy: buddyPowerupUrl,
  sparks: sparksPowerupUrl,
};
const POWER_LOOP_SOUND: Record<string, string | undefined> = {
  bitsy: bitsySpeedUrl,
  ginny: ginnyClawsUrl,
  buddy: buddyBounceUrl,
  // Sparks has no character loop — pigs each oink on their own schedule.
};
const PIG_OINKS: string[] = [pigOink1Url, pigOink2Url, pigSqueakUrl];

const POWERUP_VOLUME = 0.45;
const POWER_LOOP_VOLUME = 0.22;
const PIG_VOLUME = 0.3;
const THEME_VOLUME = 0.25;

let themeMusic: HTMLAudioElement | null = null;
let themeMusicLoading: Promise<void> | null = null;
function isThemeMusicMenuState(): boolean {
  return state === "mode-select" || state === "character-select" || state === "score-entry";
}
function ensureThemeMusic(): void {
  if (muted || !isThemeMusicMenuState()) return;
  // A prior play() may have been rejected before the browser granted user
  // activation. Retry a paused element on the next activating input.
  if (themeMusic) {
    if (themeMusic.paused) themeMusic.play().catch(() => {});
    return;
  }
  if (themeMusicLoading) return;
  themeMusicLoading = loadThemeSong().then(({ default: themeSongUrl }) => {
    // The user may have left the menus or muted audio while the asset loaded.
    if (muted || !isThemeMusicMenuState()) return;
    const a = new Audio(themeSongUrl);
    trackMedia(a); mediaSourceLevels.set(a, { channel: "music", level: THEME_VOLUME }); a.muted = muted;
    a.loop = true;
    a.volume = THEME_VOLUME * volumeLevels.music / 100;
    themeMusic = a;
    a.play().catch(() => {});
  }).catch(() => {}).finally(() => { themeMusicLoading = null; });
}
function pauseThemeMusic(): void {
  themeMusic?.pause();
}
function resumeThemeMusic(): void {
  if (!themeMusic) return;
  // .play() resumes from paused position because we never set currentTime.
  themeMusic.play().catch(() => {});
}

function playOneShot(src: string, volume = POWERUP_VOLUME): void {
  const a = new Audio(src);
  trackMedia(a); mediaSourceLevels.set(a, { channel: "effects", level: volume }); a.muted = muted;
  a.volume = volume * volumeLevels.effects / 100;
  a.play().catch(() => { activeMedia.delete(a); });
}
function startLoopAudio(src: string, volume = POWER_LOOP_VOLUME): HTMLAudioElement {
  const a = new Audio(src);
  trackMedia(a); mediaSourceLevels.set(a, { channel: "effects", level: volume }); a.muted = muted;
  a.volume = volume * volumeLevels.effects / 100;
  a.loop = true;
  a.play().catch(() => { activeMedia.delete(a); });
  return a;
}
function stopLoopAudio(a: HTMLAudioElement | null): void {
  if (!a) return;
  try {
    a.pause();
    a.currentTime = 0;
    activeMedia.delete(a);
  } catch {
    // ignore
  }
}

let audioCtx: AudioContext | null = null;
let effectsGain: GainNode | null = null;
function updateAudioLevels(): void {
  for (const media of activeMedia) {
    const source = mediaSourceLevels.get(media);
    if (source) media.volume = source.level * volumeLevels[source.channel] / 100;
  }
  if (audioCtx && effectsGain) {
    effectsGain.gain.setTargetAtTime(muted ? 0 : volumeLevels.effects / 100, audioCtx.currentTime, 0.02);
  }
}
function audio(): AudioContext {
  if (!audioCtx) {
    audioCtx = new AudioContext();
    effectsGain = audioCtx.createGain();
    effectsGain.gain.value = muted ? 0 : volumeLevels.effects / 100;
    effectsGain.connect(audioCtx.destination);
  }
  return audioCtx;
}
function blip(freq: number, dur: number, type: OscillatorType = "sine", gain = 0.08): void {
  try {
    const a = audio();
    if (a.state === "suspended") a.resume();
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.value = gain;
    g.gain.setValueAtTime(gain, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
    o.connect(g);
    g.connect(effectsGain!);
    o.start();
    o.stop(a.currentTime + dur);
  } catch {
    // best-effort
  }
}
function rescueChime(): void {
  blip(880, 0.12, "triangle", 0.1);
  setTimeout(() => blip(1320, 0.16, "triangle", 0.09), 80);
  setTimeout(() => blip(1760, 0.2, "triangle", 0.07), 180);
}
function winFanfare(): void {
  const notes = [523, 659, 784, 1047];
  notes.forEach((n, i) => setTimeout(() => blip(n, 0.18, "triangle", 0.1), i * 120));
}

let beamNodes:
  | { mainGain: GainNode; oscs: OscillatorNode[]; lfo: OscillatorNode }
  | null = null;
function startBeamSound(): void {
  if (beamNodes) return;
  try {
    const a = audio();
    if (a.state === "suspended") a.resume();
    const osc1 = a.createOscillator();
    osc1.type = "triangle";
    osc1.frequency.value = 110;
    const osc2 = a.createOscillator();
    osc2.type = "sine";
    osc2.frequency.value = 165;
    const filter = a.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 600;
    const mainGain = a.createGain();
    mainGain.gain.setValueAtTime(0, a.currentTime);
    mainGain.gain.linearRampToValueAtTime(0.012, a.currentTime + 0.15);
    const lfo = a.createOscillator();
    lfo.type = "sine";
    lfo.frequency.value = 4;
    const lfoDepth = a.createGain();
    lfoDepth.gain.value = 0.005;
    lfo.connect(lfoDepth);
    lfoDepth.connect(mainGain.gain);
    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(mainGain);
    mainGain.connect(effectsGain!);
    osc1.start();
    osc2.start();
    lfo.start();
    beamNodes = { mainGain, oscs: [osc1, osc2], lfo };
  } catch {
    // best-effort
  }
}
function stopBeamSound(): void {
  if (!beamNodes) return;
  try {
    const a = audio();
    const { mainGain, oscs, lfo } = beamNodes;
    mainGain.gain.cancelScheduledValues(a.currentTime);
    mainGain.gain.setValueAtTime(mainGain.gain.value, a.currentTime);
    mainGain.gain.linearRampToValueAtTime(0, a.currentTime + 0.12);
    for (const osc of oscs) osc.stop(a.currentTime + 0.14);
    lfo.stop(a.currentTime + 0.14);
  } catch {
    // best-effort
  }
  beamNodes = null;
}

// --- Game lifecycle ------------------------------------------------------

const HERO_SPEED = 3.4;
const HERO_RADIUS = 22;
const KITTEN_SPEED = 1.3;
const KITTEN_RADIUS = 22;
const PULSE_RANGE = TILE * 3.2;

function moveWithCollision(
  pos: Vec,
  vx: number,
  vy: number,
  radius: number,
): { x: number; y: number; vx: number; vy: number } {
  let { x, y } = pos;
  const r = radius * 0.6;
  const nextX = x + vx;
  const xClear =
    !isBlocked(nextX - r, y - r) &&
    !isBlocked(nextX + r, y - r) &&
    !isBlocked(nextX - r, y + r) &&
    !isBlocked(nextX + r, y + r) &&
    nextX > radius &&
    nextX < W - radius;
  if (xClear) x = nextX;
  else vx = 0;
  const nextY = y + vy;
  const yClear =
    !isBlocked(x - r, nextY - r) &&
    !isBlocked(x + r, nextY - r) &&
    !isBlocked(x - r, nextY + r) &&
    !isBlocked(x + r, nextY + r) &&
    nextY > radius &&
    nextY < H - radius;
  if (yClear) y = nextY;
  else vy = 0;
  return { x, y, vx, vy };
}

function startGame(restartPaused = false): void {
  clearBossReminderFeedback();
  cancelPendingScoreEntry();
  lastRescuedKittenName = null;
  pauseView.clear();
  if (!restartPaused && awardTwoHeroSticker(mode)) queueHeaderFeedback(TWO_HERO_STICKER_MESSAGE, TWO_HERO_STICKER_DURATION_MS, { ink: TWO_HERO_STICKER_INK });
  for (const hero of players) stopLoopAudio(hero.powerLoop);
  stopBeamSound();
  if (restartPaused) {
    gameplayClock.reset();
    gameplayClock.setPaused(true);
  } else {
    pauseController.reset();
    gameplayClock.reset();
  }
  justPressed.clear();
  keys.clear();
  players.length = 0;
  pawPrintState = createPawPrintState();
  const charsToUse: Character[] = mode === 1 ? [p1Char!] : [p1Char!, p2Char!];
  if (!restartPaused && recordPlayedHeroes(charsToUse.map((hero) => hero.id), CHARACTERS.map((hero) => hero.id), safeHeroStorage())) {
    queueHeaderFeedback(ALL_HEROES_STICKER_MESSAGE, ALL_HEROES_STICKER_DURATION_MS, { ink: ALL_HEROES_STICKER_INK });
  }
  const startPositions: Vec[] = mode === 1
    ? [{ x: W / 2, y: H / 2 }]
    : [{ x: W * 0.32, y: H / 2 }, { x: W * 0.68, y: H / 2 }];
  for (let i = 0; i < charsToUse.length; i++) {
    players.push({
      x: startPositions[i].x,
      y: startPositions[i].y,
      vx: 0,
      vy: 0,
      facing: 1,
      bounce: 0,
      character: getCapeColour(charsToUse[i], i === 0 ? p1CapeIndex : p2CapeIndex),
      controls: i === 0 ? ARROW_CONTROLS : WASD_CONTROLS,
      label: `P${i + 1}`,
      lockedTarget: null,
      activePower: null,
      powerLoop: null,
    });
  }
  score = 0;
  announcedNewBestScore = false;
  scoreEl.textContent = "0";
  particles.length = 0;
  powerUps.length = 0;
  floatingScores.length = 0;
  level = 1;
  lastLevelScored = 0;
  applyLevelMode();
  // First power-up arrives quickly so play feels eventful from the start;
  // subsequent ones come on the regular cycle (halved in 2P).
  nextPowerUpSpawnTime = gameplayNow() + POWERUP_FIRST_DELAY_MS;
  buildCity();
  spawnKittens();
  // Day = Mr. Puppypaws, Night = the Cat Burglar — every level has a boss.
  boss = makeBoss(isNight ? "burglar" : "puppy");
  bossReminderQueued = false;
  bossSpeech = createBossSpeechState();
  // Theme song is for the menus; gameplay has its own ambient sounds.
  pauseThemeMusic();
  state = "playing";
  playStartedAt = gameplayNow();
  lastKittenCue = createLastKittenCueState();
  kittenSpeech = createKittenSpeechState();
  syncGameplayHelpVisibility();
  if (restartPaused) pauseController.setPaused(true);
}

function heroSpeedMultiplier(h: Hero): number {
  if (!h.activePower) return 1;
  switch (h.activePower.kind) {
    case "bitsy-trail": return 2;
    case "sparks-pigs": return 1.5;
    case "ginny-claws": return 1.25;
    case "buddy-grow": return 1.25;
    case "moonlight": return 1;
  }
}
function heroSizeMultiplier(h: Hero): number {
  return h.activePower?.kind === "buddy-grow" ? BUDDY_SCALE : 1;
}

function heroCatchRadius(h: Hero): number {
  // Buddy's blitzball ignores sprite scale — the catch zone matches the
  // visible orb instead so kittens get scooped at the edge of the ball.
  if (h.activePower?.kind === "buddy-grow") return BUDDY_CATCH_RADIUS;
  return HERO_RADIUS * heroSizeMultiplier(h);
}

function pointsForKitten(k: Kitten, now: number): number {
  const elapsedSec = (now - k.spawnTime) / 1000;
  const raw = KITTEN_BASE_POINTS - elapsedSec * KITTEN_DECAY_PER_SEC;
  return Math.max(KITTEN_MIN_POINTS, Math.round(raw));
}

function pointsForBoss(b: Boss, now: number): number {
  // Active time only — i-frames are paused for scoring.
  const activeMs = (now - b.spawnTime) - b.totalInvulnTime;
  const elapsedSec = Math.max(0, activeMs / 1000);
  const raw = BOSS_BASE_POINTS - elapsedSec * BOSS_DECAY_PER_SEC;
  return Math.max(BOSS_MIN_POINTS, Math.round(raw));
}

function awardPoints(amount: number, atX: number, atY: number): void {
  score += amount;
  scoreEl.textContent = score.toLocaleString();
  if (state === "playing" && !announcedNewBestScore && hasStoredScoreFor(mode) && score > topScoreFor(mode)) {
    announcedNewBestScore = true;
    queueHeaderFeedback("New best score!", 3000);
  }
  floatingScores.push({
    x: atX,
    y: atY,
    amount,
    life: 70,
    maxLife: 70,
  });
}

function kittenDisplayName(kitten: Kitten): string {
  const index = kittens.indexOf(kitten);
  return KITTEN_NAMES[index] ?? KITTEN_NAMES[index % KITTEN_NAMES.length];
}

function catchKitten(k: Kitten): void {
  if (k.saved) return;
  lastRescuedKittenName = kittenDisplayName(k);
  k.saved = true;
  recordLifetimeRescues(1);
  const now = gameplayNow();
  showFirstKittenSticker();
  awardPoints(pointsForKitten(k, now), k.x, k.y);
  rescueChime();
  emitRescueBurst(k.x, k.y);
  queueBossReminderAfterFinalRescue();
  checkLevelComplete();
}

function queueBossReminderAfterFinalRescue(): void {
  if (bossReminderQueued || !boss || boss.caught || !kittens.every((kitten) => kitten.saved)) return;
  bossReminderQueued = true;
  queuedHeaderFeedback.unshift({
    text: `Now catch ${boss.kind === "puppy" ? "Mr. Puppypaws" : "the Cat Burglar"}!`,
    duration: 3000,
    look: {},
  });
}

function showFirstKittenSticker(): void {
  let storage: Storage;
  try {
    storage = window.localStorage;
  } catch {
    return;
  }
  if (!awardFirstKittenSticker(storage)) return;
  queueHeaderFeedback(FIRST_KITTEN_STICKER_MESSAGE, FIRST_KITTEN_STICKER_DURATION_MS, { ink: FIRST_KITTEN_STICKER_INK, size: FIRST_KITTEN_STICKER_TEXT });
}

function checkLevelComplete(): void {
  if (kittens.length === 0) return;
  if (!kittens.every((kk) => kk.saved)) return;
  if (boss && !boss.caught) return; // boss must be caught first
  winFanfare();
  stopBeamSound();
  // Reset all active powers + clear power-ups for the transition.
  for (const p of players) endPower(p);
  powerUps.length = 0;
  lastLevelScored = level;
  if (level >= MAX_LEVELS) {
    cancelPendingScoreEntry();
    scoreEntryTimer = setTimeout(() => {
      scoreEntryTimer = null;
      if (state === "playing") beginScoreEntry();
    }, 1800);
  } else {
    intermissionEndsAt = gameplayNow() + INTERMISSION_MS;
    state = "intermission";
    kittenSpeech = createKittenSpeechState();
    syncGameplayHelpVisibility();
    intermissionTimer = setTimeout(() => {
      intermissionTimer = null;
      if (state === "intermission") advanceLevel();
    }, INTERMISSION_MS);
  }
}

function activatePower(p: Hero): void {
  const now = gameplayNow();
  if (p.character.id === "luna") {
    p.activePower = { kind: "moonlight", endsAt: now + GAMEPLAY_TIMING.moonlightDurationMs };
    playOneShot(sparksPowerupUrl);
    const rescued = rescueKittensInRadius(p, kittens);
    if (rescued.length) recordLifetimeRescues(rescued.length);
    for (const k of rescued) {
      const kitten = k as Kitten;
      lastRescuedKittenName = kittenDisplayName(kitten);
      showFirstKittenSticker();
      awardPoints(pointsForKitten(kitten, now), kitten.x, kitten.y);
      rescueChime();
      emitRescueBurst(kitten.x, kitten.y);
    }
    if (rescued.length) {
      queueBossReminderAfterFinalRescue();
      checkLevelComplete();
    }
    return;
  }
  switch (p.character.id) {
    case "bitsy":
      p.activePower = { kind: "bitsy-trail", endsAt: now + BITSY_DURATION_MS, trail: [] };
      break;
    case "ginny":
      p.activePower = {
        kind: "ginny-claws",
        endsAt: now + GINNY_CLAWS_INTERVAL_MS * GINNY_CLAWS_TOTAL + 200,
        nextClawAt: now + 100,
        clawsRemaining: GINNY_CLAWS_TOTAL,
        swipes: [],
      };
      break;
    case "buddy":
      p.activePower = { kind: "buddy-grow", endsAt: now + BUDDY_DURATION_MS };
      break;
    case "sparks":
      p.activePower = {
        kind: "sparks-pigs",
        endsAt: now + SPARKS_DURATION_MS,
        pigs: spawnPigs(p, SPARKS_PIG_COUNT),
      };
      break;
  }
  // One-shot character announcement when the power activates.
  const oneShot = POWERUP_SOUND[p.character.id];
  if (oneShot) playOneShot(oneShot);
  // Loop sound that runs for the duration of the power, if any.
  const loopUrl = POWER_LOOP_SOUND[p.character.id];
  if (loopUrl) {
    stopLoopAudio(p.powerLoop);
    p.powerLoop = startLoopAudio(loopUrl);
  }
}

function endPower(p: Hero): void {
  p.activePower = null;
  stopLoopAudio(p.powerLoop);
  p.powerLoop = null;
}

function spawnPigs(spawner: Hero, count: number): Pig[] {
  const now = gameplayNow();
  const pigs: Pig[] = [];
  for (let i = 0; i < count; i++) {
    const a = (Math.PI * 2 * i) / count;
    pigs.push({
      x: spawner.x + Math.cos(a) * 24,
      y: spawner.y + Math.sin(a) * 24,
      vx: Math.cos(a) * 1.5,
      vy: Math.sin(a) * 1.5,
      wanderTimer: 30 + Math.random() * 60,
      bob: Math.random() * Math.PI * 2,
      // Stagger first oinks across 0.3-2.5s so they don't all squeak at once.
      nextOinkAt: now + 300 + Math.random() * 2200,
    });
  }
  return pigs;
}

function trySpawnPowerUp(now: number): void {
  if (powerUps.length >= powerUpCap() || now < nextPowerUpSpawnTime) return;
  for (let attempt = 0; attempt < 80; attempt++) {
    const c = 1 + Math.floor(Math.random() * (COLS - 2));
    const r = 1 + Math.floor(Math.random() * (ROWS - 2));
    if (map[r][c] === 1) continue;
    const x = c * TILE + TILE / 2;
    const y = r * TILE + TILE / 2;
    if (players.some((p) => Math.hypot(p.x - x, p.y - y) < 110)) continue;
    // Don't pile two orbs on top of each other in 2P mode.
    if (powerUps.some((existing) => Math.hypot(existing.x - x, existing.y - y) < 90)) continue;
    powerUps.push({ x, y, spawnTime: now });
    // Schedule the next spawn even if we're not yet at the cap, so 2P fills up faster.
    nextPowerUpSpawnTime = now + powerUpIntervalMs();
    return;
  }
  // Couldn't place — try again in 2s.
  nextPowerUpSpawnTime = now + 2000;
}

// --- Update --------------------------------------------------------------

function update(): void {
  if (state === "mode-select") updateModeSelect();
  else if (state === "character-select") updateCharSelect();
  else if (state === "intermission") updateIntermission();
  else if (state === "score-entry") updateScoreEntry();
  else updatePlaying();
  clearJust();
}

function updateIntermission(): void {
  if (consumeJust("escape")) {
    if (intermissionTimer !== null) clearTimeout(intermissionTimer);
    intermissionTimer = null;
    pauseController.reset();
    stopBeamSound();
    resetCurrentLiveScore();
    resumeThemeMusic();
    enterModeSelect();
    syncGameplayHelpVisibility();
    return;
  }
  // Floating-score particles still drift up during the pause for a nice
  // "tally" feel, but otherwise the world is frozen.
  for (const fs of floatingScores) {
    if (motionPreference === "full") fs.y -= 0.5;
    fs.life--;
  }
  for (let i = floatingScores.length - 1; i >= 0; i--) {
    if (floatingScores[i].life <= 0) floatingScores.splice(i, 1);
  }
}

function updateScoreEntry(): void {
  if (!scoreEntry) return;
  if (!scoreEntry.submitted) {
    if (consumeJust("arrowup") || consumeJust("w")) {
      scoreEntry.letters[scoreEntry.cursorPos] =
        rotateLetter(scoreEntry.letters[scoreEntry.cursorPos], -1);
    }
    if (consumeJust("arrowdown") || consumeJust("s")) {
      scoreEntry.letters[scoreEntry.cursorPos] =
        rotateLetter(scoreEntry.letters[scoreEntry.cursorPos], 1);
    }
    if (consumeJust("arrowleft") || consumeJust("a")) {
      scoreEntry.cursorPos = Math.max(0, scoreEntry.cursorPos - 1) as 0 | 1 | 2;
    }
    if (consumeJust("arrowright") || consumeJust("d")) {
      scoreEntry.cursorPos = Math.min(2, scoreEntry.cursorPos + 1) as 0 | 1 | 2;
    }
    if (consumeJust("enter") || consumeJust(" ")) submitScore();
  } else {
    // After submission, ENTER returns to mode-select for a fresh game.
    if (consumeJust("enter") || consumeJust(" ") || consumeJust("escape")) {
      clearScorePlacementFeedback();
      clearCompletedGameMessage();
      scoreEntry = null;
      resetCurrentLiveScore();
      enterModeSelect();
    }
  }
}

function updateModeSelect(): void {
  if (consumeJust("arrowleft") || consumeJust("a") || consumeJust("1")) {
    modeSelectIdx = 0;
  }
  if (consumeJust("arrowright") || consumeJust("d") || consumeJust("2")) {
    modeSelectIdx = 1;
  }
  if (consumeJust("enter") || consumeJust(" ")) {
    selectTitlePlayerCount(modeSelectIdx === 0 ? 1 : 2);
  }
}

function safeHeroStorage(): Pick<Storage, "getItem" | "setItem"> | null {
  try { return window.localStorage; } catch { return null; }
}
function safeCapeStorage(): Pick<Storage, "getItem" | "setItem"> | null {
  try { return window.localStorage; } catch { return null; }
}

function safeTitleTipStorage(): Pick<Storage, "getItem" | "setItem"> | null {
  try { return window.localStorage; } catch { return null; }
}

function enterModeSelect(): void {
  clearBossReminderFeedback();
  currentTitleTip = getTitleTip(safeTitleTipStorage());
  titleVisibleAt = performance.now();
  state = "mode-select";
}

function safeLifetimeRescueStorage(): Pick<Storage, "getItem" | "setItem"> | undefined {
  try { return window.localStorage; } catch { return undefined; }
}

function readPawPrintCape(heroCape: string, player: number): string {
  try {
    return resolvePawPrintCape(heroCape, window.localStorage.getItem(PAW_PRINT_DRESS_UP_STORAGE_KEY), player);
  } catch {
    return heroCape;
  }
}

function isCharTaken(idx: number): boolean {
  return charSelectingPlayer === 1 && p1Char === CHARACTERS[idx];
}

function updateCharSelect(): void {
  if (consumeJust("y")) {
    const player = charSelectingPlayer === 0 ? 1 : 2;
    if (player === 1) {
      p1HatIndex = shiftedHatSelection ? (p1HatIndex + HATS.length - 1) % HATS.length : nextHatIndex(p1HatIndex);
      writeHatIndex(1, p1HatIndex, safeHeroStorage() ?? undefined);
    } else {
      p2HatIndex = shiftedHatSelection ? (p2HatIndex + HATS.length - 1) % HATS.length : nextHatIndex(p2HatIndex);
      writeHatIndex(2, p2HatIndex, safeHeroStorage() ?? undefined);
    }
    shiftedHatSelection = false;
  }
  if (consumeJust("escape")) {
    const restoredIndex = randomUndo.undo(charSelectingPlayer);
    if (restoredIndex !== null) {
      charSelectIdx = restoredIndex;
      return;
    }
    randomUndo.clear();
    if (charSelectingPlayer === 1 && p1Char) {
      // Back to P1 pick, restoring P1's previous selection.
      const prevIdx = CHARACTERS.indexOf(p1Char);
      p1Char = null;
      charSelectingPlayer = 0;
      charSelectIdx = prevIdx >= 0 ? prevIdx : 0;
    } else {
      enterModeSelect();
    }
    return;
  }
  if (consumeJust("r")) {
    randomUndo.roll(charSelectingPlayer, charSelectIdx);
    charSelectIdx = chooseRandomAvailableHero({ characters: CHARACTERS, currentIndex: charSelectIdx, picked: p1Char ? [p1Char] : [], randomValue: Math.random() }).index;
  }
  const numberKeys = ["1", "2", "3", "4", "5"];
  const requestedIndex = numberKeys.findIndex((key) => consumeJust(key));
  if (requestedIndex !== -1 && !isCharTaken(requestedIndex)) {
    randomUndo.clear();
    charSelectIdx = requestedIndex;
  }
  let dir = 0;
  if (consumeJust("arrowright") || consumeJust("d")) dir = 1;
  else if (consumeJust("arrowleft") || consumeJust("a")) dir = -1;
  if (dir !== 0) {
    randomUndo.clear();
    let next = charSelectIdx;
    for (let i = 0; i < CHARACTERS.length; i++) {
      next = (next + dir + CHARACTERS.length) % CHARACTERS.length;
      if (selectCharacter(mode, charSelectingPlayer === 0 ? 1 : 2, next, p1Char ? [p1Char] : [])) break;
    }
    charSelectIdx = next;
  }
  if (consumeJust("enter") || consumeJust(" ")) {
    randomUndo.clear();
    const selection = selectCharacter(mode, charSelectingPlayer === 0 ? 1 : 2, charSelectIdx, p1Char ? [p1Char] : []);
    if (!selection) return;
    if (charSelectingPlayer === 0) {
      p1Char = selection.selected;
      writeHeroSelectionPreference(safeHeroStorage(), 1, selection.selected.id);
      if (mode === 2) {
        charSelectingPlayer = 1;
        const heroIds = CHARACTERS.map((hero) => hero.id);
        const remembered = readHeroSelectionPreference(safeHeroStorage(), 2, heroIds);
        charSelectIdx = remembered === null
          ? selection.nextIndex
          : initialHeroSelectionIndex(heroIds, remembered, [selection.selected.id]);
      } else {
        startGame();
      }
    } else {
      p2Char = selection.selected;
      writeHeroSelectionPreference(safeHeroStorage(), 2, selection.selected.id);
      startGame();
    }
  }
}

function updatePlaying(): void {
  if (pauseController.paused) return;
  if (consumeJust("escape")) {
    cancelPendingScoreEntry();
    stopBeamSound();
    for (const p of players) endPower(p);
    resetCurrentLiveScore();
    resumeThemeMusic();
    enterModeSelect();
    syncGameplayHelpVisibility();
    return;
  }

  const now = gameplayNow();
  trySpawnPowerUp(now);

  for (const p of players) {
    const controls = players.length === 1 ? [ARROW_CONTROLS, WASD_CONTROLS] : [p.controls];
    const want = inputForControls(controls);
    const speed = HERO_SPEED * heroSpeedMultiplier(p);
    p.vx += (want.x * speed - p.vx) * 0.35;
    p.vy += (want.y * speed - p.vy) * 0.35;
  }
  // Per-player movement (speed multiplier from active power).
  players.forEach((p) => {
    if (Math.abs(p.vx) > 0.05) p.facing = p.vx > 0 ? 1 : -1;
    p.x = Math.max(HERO_RADIUS, Math.min(W - HERO_RADIUS, p.x + p.vx));
    p.y = Math.max(HERO_RADIUS, Math.min(H - HERO_RADIUS, p.y + p.vy));
    p.bounce += Math.hypot(p.vx, p.vy) * 0.08;
  });
  advancePawPrints(pawPrintState, players.map((p, index) => ({
    id: `p${index}`,
    x: p.x,
    y: p.y,
    cape: readPawPrintCape(p.character.cape, index + 1),
    bitsyTrail: p.activePower?.kind === "bitsy-trail",
  })), now);

  // Power-up pickup — only players without an active power can grab one.
  // Iterate backwards so we can splice out collected orbs safely.
  for (let oi = powerUps.length - 1; oi >= 0; oi--) {
    const orb = powerUps[oi];
    for (const p of players) {
      if (p.activePower) continue;
      const heroR = HERO_RADIUS * heroSizeMultiplier(p);
      if (Math.hypot(p.x - orb.x, p.y - orb.y) < heroR + POWERUP_PICKUP_RADIUS) {
        activatePower(p);
        powerUps.splice(oi, 1);
        // If we're now below the cap, schedule a fresh spawn timer.
        if (powerUps.length < powerUpCap()) {
          nextPowerUpSpawnTime = now + powerUpIntervalMs();
        }
        break;
      }
    }
  }

  // Per-power updates (trails, claws, pigs, expirations).
  for (const p of players) {
    const ap = p.activePower;
    if (!ap) continue;
    const expired = now >= ap.endsAt;
    if (ap.kind === "moonlight") {
      if (expireMoonlightPower(ap, now)) endPower(p);
    } else if (ap.kind === "bitsy-trail") {
      if (!expired) ap.trail.push({ x: p.x, y: p.y, time: now });
      while (ap.trail.length > 0 && now - ap.trail[0].time > BITSY_TRAIL_LIFETIME_MS) {
        ap.trail.shift();
      }
      // Catch any kitten that touches the trail.
      for (const k of kittens) {
        if (k.saved) continue;
        for (const pt of ap.trail) {
          if (Math.hypot(k.x - pt.x, k.y - pt.y) < KITTEN_RADIUS + 12) {
            catchKitten(k);
            break;
          }
        }
      }
      // The trail also damages the boss.
      for (const pt of ap.trail) {
        if (tryHitBoss(pt.x, pt.y, 12)) break;
      }
      if (expired && ap.trail.length === 0) endPower(p);
    } else if (ap.kind === "ginny-claws") {
      if (ap.clawsRemaining > 0 && now >= ap.nextClawAt) {
        ap.swipes.push({ x: p.x, y: p.y, startTime: now, lifetime: GINNY_CLAW_LIFETIME_MS });
        ap.clawsRemaining--;
        ap.nextClawAt = now + GINNY_CLAWS_INTERVAL_MS;
        // Slash chime placeholder.
        blip(1200, 0.05, "sawtooth", 0.06);
        setTimeout(() => blip(800, 0.06, "sawtooth", 0.05), 30);
      }
      ap.swipes = ap.swipes.filter((s) => now - s.startTime < s.lifetime);
      // Slash zone: circular cover roughly matching the X's bounding area.
      for (const swipe of ap.swipes) {
        for (const k of kittens) {
          if (k.saved) continue;
          if (Math.hypot(k.x - swipe.x, k.y - swipe.y) < GINNY_CLAW_RADIUS + KITTEN_RADIUS) {
            catchKitten(k);
          }
        }
        // Slashes also damage the boss.
        tryHitBoss(swipe.x, swipe.y, GINNY_CLAW_RADIUS);
      }
      if (ap.clawsRemaining === 0 && ap.swipes.length === 0 && expired) {
        endPower(p);
      }
    } else if (ap.kind === "buddy-grow") {
      // Catch handled in the main rescue check (size multiplier expands reach).
      if (expired) endPower(p);
    } else if (ap.kind === "sparks-pigs") {
      for (const pig of ap.pigs) {
        pig.bob += 0.18;
        if (now >= pig.nextOinkAt) {
          const url = PIG_OINKS[Math.floor(Math.random() * PIG_OINKS.length)];
          playOneShot(url, PIG_VOLUME);
          // Random 2-4s interval, with a tiny extra jitter so they don't sync up.
          pig.nextOinkAt = now + 2000 + Math.random() * 2000 + (Math.random() * 100);
        }
        pig.wanderTimer--;
        if (pig.wanderTimer <= 0) {
          const angle = Math.random() * Math.PI * 2;
          // 20% faster wander velocity.
          const sp = (1.2 + Math.random() * 0.8) * 1.2;
          pig.vx = Math.cos(angle) * sp;
          pig.vy = Math.sin(angle) * sp;
          pig.wanderTimer = 40 + Math.random() * 80;
        }
        pig.x += pig.vx;
        pig.y += pig.vy;
        if (pig.x < 16) { pig.x = 16; pig.vx = Math.abs(pig.vx); }
        if (pig.x > W - 16) { pig.x = W - 16; pig.vx = -Math.abs(pig.vx); }
        if (pig.y < 16) { pig.y = 16; pig.vy = Math.abs(pig.vy); }
        if (pig.y > H - 16) { pig.y = H - 16; pig.vy = -Math.abs(pig.vy); }
        for (const k of kittens) {
          if (k.saved) continue;
          // Catch radius scaled with the bigger pig sprite.
          if (Math.hypot(k.x - pig.x, k.y - pig.y) < KITTEN_RADIUS + 20) {
            catchKitten(k);
          }
        }
        // Pigs also bonk the boss on contact.
        tryHitBoss(pig.x, pig.y, 20);
      }
      if (expired) endPower(p);
    }
  }

  // Per-player gravity-pulse target lock.
  for (const p of players) {
    let target: Kitten | null = null;
    let dist = PULSE_RANGE;
    for (const k of kittens) {
      if (k.saved) continue;
      const d = Math.hypot(k.x - p.x, k.y - p.y);
      if (d < dist) {
        dist = d;
        target = k;
      }
    }
    p.lockedTarget = target;
  }
  for (const k of kittens) k.held = false;
  for (const p of players) if (p.lockedTarget) p.lockedTarget.held = true;

  if (players.some((p) => p.lockedTarget)) startBeamSound();
  else stopBeamSound();

  // Kitten wander + flee.
  for (const k of kittens) {
    if (k.saved) continue;
    k.wiggle += 0.12;
    if (k.held) {
      k.vx = 0;
      k.vy = 0;
      k.wanderTimer = 0;
      continue;
    }
    k.wanderTimer--;
    if (k.wanderTimer <= 0) {
      if (Math.random() < 0.25) {
        k.vx = 0;
        k.vy = 0;
        k.wanderTimer = 30 + Math.random() * 40;
      } else {
        // Flee from the nearest player.
        let nearest = players[0];
        let nd = Math.hypot(nearest.x - k.x, nearest.y - k.y);
        for (let i = 1; i < players.length; i++) {
          const d = Math.hypot(players[i].x - k.x, players[i].y - k.y);
          if (d < nd) {
            nd = d;
            nearest = players[i];
          }
        }
        const dx = k.x - nearest.x;
        const dy = k.y - nearest.y;
        const dl = Math.hypot(dx, dy) || 1;
        const fleeWeight = nd < 220 ? 0.6 : 0.15;
        const rx = Math.random() * 2 - 1;
        const ry = Math.random() * 2 - 1;
        const dirX = (dx / dl) * fleeWeight + rx * (1 - fleeWeight);
        const dirY = (dy / dl) * fleeWeight + ry * (1 - fleeWeight);
        const dl2 = Math.hypot(dirX, dirY) || 1;
        k.vx = (dirX / dl2) * KITTEN_SPEED;
        k.vy = (dirY / dl2) * KITTEN_SPEED;
        k.wanderTimer = 60 + Math.random() * 90;
      }
    }
    const km = moveWithCollision(k, k.vx, k.vy, KITTEN_RADIUS);
    if (km.vx === 0 && k.vx !== 0) k.wanderTimer = 0;
    if (km.vy === 0 && k.vy !== 0) k.wanderTimer = 0;
    k.x = km.x;
    k.y = km.y;
    k.vx = km.vx;
    k.vy = km.vy;
  }

  // Rescue: any player who touches a kitten saves it (Buddy's blitzball
  // dramatically expands reach to match the visible orb).
  for (const k of kittens) {
    if (k.saved) continue;
    for (const p of players) {
      const heroR = heroCatchRadius(p);
      if (Math.hypot(k.x - p.x, k.y - p.y) < heroR + KITTEN_RADIUS - 8) {
        catchKitten(k);
        break;
      }
    }
  }

  // Cat Burglar: AI + hit detection.
  if (boss && !boss.caught) {
    updateBoss(now);
    // Direct hero contact registers a hit (subject to invulnerability).
    for (const p of players) {
      const heroR = heroCatchRadius(p);
      if (tryHitBoss(p.x, p.y, heroR - 6)) break;
    }
  }

  // Particles.
  for (const pr of particles) {
    if (motionPreference === "full") {
      pr.x += pr.vx;
      pr.y += pr.vy;
      pr.vy += -0.02;
      pr.vx *= 0.99;
      pr.vy *= 0.99;
      pr.rot += pr.vrot;
    }
    pr.life--;
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    if (particles[i].life <= 0) particles.splice(i, 1);
  }
  // Floating "+points" callouts drift up and fade.
  for (const fs of floatingScores) {
    if (motionPreference === "full") fs.y -= 0.7;
    fs.life--;
  }
  for (let i = floatingScores.length - 1; i >= 0; i--) {
    if (floatingScores[i].life <= 0) floatingScores.splice(i, 1);
  }
}

function emitRescueBurst(x: number, y: number): void {
  for (let i = 0; i < 10; i++) {
    const angle = (Math.PI * 2 * i) / 10 + Math.random() * 0.4;
    const speed = 1 + Math.random() * 1.2;
    particles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 1.2,
      life: 90, maxLife: 90,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.08,
      scale: 0.8 + Math.random() * 0.6,
      kind: "heart",
      color: PARTICLE_COLORS[Math.floor(Math.random() * 3)],
    });
  }
  for (let i = 0; i < 8; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 0.6 + Math.random() * 1.6;
    particles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 0.6,
      life: 70, maxLife: 70,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.18,
      scale: 0.7 + Math.random() * 0.7,
      kind: "star",
      color: PARTICLE_COLORS[3 + Math.floor(Math.random() * 3)],
    });
  }
  for (let i = 0; i < 14; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 0.4 + Math.random() * 2;
    particles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 0.4,
      life: 50, maxLife: 50,
      rot: 0, vrot: 0,
      scale: 0.5 + Math.random() * 0.6,
      kind: "sparkle",
      color: PARTICLE_COLORS[Math.floor(Math.random() * PARTICLE_COLORS.length)],
    });
  }
}

// --- Scoreboard persistence ---------------------------------------------

function loadScoreboard(): Scoreboard {
  try {
    const raw = localStorage.getItem(SCOREBOARD_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Scoreboard;
      if (parsed && Array.isArray(parsed.p1) && Array.isArray(parsed.p2)) {
        return parsed;
      }
    }
  } catch {
    // ignore — fall through to fresh board
  }
  return { p1: [], p2: [] };
}
function saveScoreboard(sb: Scoreboard): void {
  try {
    localStorage.setItem(SCOREBOARD_KEY, JSON.stringify(sb));
  } catch {
    // best-effort
  }
}
function loadScoreEntryInitials(): [string, string, string] {
  try {
    const saved = localStorage.getItem(SCORE_ENTRY_INITIALS_KEY);
    if (saved && /^[A-Z]{3}$/.test(saved)) {
      return [saved[0], saved[1], saved[2]];
    }
  } catch {
    // Storage can be unavailable; use the default initials.
  }
  return ["A", "A", "A"];
}
function saveScoreEntryInitials(letters: [string, string, string]): void {
  try {
    localStorage.setItem(SCORE_ENTRY_INITIALS_KEY, letters.join(""));
  } catch {
    // Remembering initials is best-effort when storage is unavailable.
  }
}
function topScoreFor(modeKind: 1 | 2): number {
  const sb = loadScoreboard();
  const list = modeKind === 1 ? sb.p1 : sb.p2;
  return list.length === 0 ? 0 : list[0].score;
}
function hasStoredScoreFor(modeKind: 1 | 2): boolean {
  const sb = loadScoreboard();
  return (modeKind === 1 ? sb.p1 : sb.p2).length > 0;
}

// --- End-of-game / score entry ------------------------------------------

function beginScoreEntry(): void {
  // The end-of-game timer runs during the pause. Clear pause state before
  // handing keyboard input to score entry and restore the normal tab title.
  pauseController.reset();
  // Stop everything that loops.
  for (const p of players) endPower(p);
  stopBeamSound();
  scoreEntry = {
    letters: loadScoreEntryInitials(),
    cursorPos: 0,
    finalScore: score,
    isHighScore: score > topScoreFor(mode),
    submitted: false,
    submittedPosition: null,
  };
  // Bring the menu music back for the score-entry screen.
  resumeThemeMusic();
  state = "score-entry";
  queueHeaderFeedback(COMPLETED_GAME_MESSAGE, 3000);
  syncGameplayHelpVisibility();
}

function rotateLetter(c: string, delta: number): string {
  const code = c.charCodeAt(0) - 65; // 'A' = 0
  const next = (code + delta + 26) % 26;
  return String.fromCharCode(65 + next);
}

function submitScore(): void {
  if (!scoreEntry || scoreEntry.submitted) return;
  // Discard any prior score-entry result before saving this game's score.
  clearScorePlacementFeedback();
  const sb = loadScoreboard();
  const list = mode === 1 ? sb.p1 : sb.p2;
  const now = new Date();
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const submittedEntry: ScoreboardEntry = {
    name: scoreEntry.letters.join(""),
    score: scoreEntry.finalScore,
    date,
  };
  list.push(submittedEntry);
  list.sort((a, b) => b.score - a.score);
  if (list.length > SCOREBOARD_LIMIT) list.length = SCOREBOARD_LIMIT;
  if (mode === 1) sb.p1 = list; else sb.p2 = list;
  saveScoreboard(sb);
  saveScoreEntryInitials(scoreEntry.letters);
  scoreEntry.submitted = true;
  const position = list.indexOf(submittedEntry) + 1;
  scoreEntry.submittedPosition = position > 0 ? position : null;
  queueHeaderFeedback(
    scoreEntry.submittedPosition === null
      ? "Not in the top ten this time. Well played!"
      : `You are number ${scoreEntry.submittedPosition}!`,
    3000,
  );
}

function isScorePlacementMessage(text: string): boolean {
  return text === "Not in the top ten this time. Well played!" || /^You are number \d+!$/.test(text);
}
function clearScorePlacementFeedback(): void {
  queuedHeaderFeedback = queuedHeaderFeedback.filter((message) => !isScorePlacementMessage(message.text));
  if (!shownHeaderMessage || !isScorePlacementMessage(shownHeaderMessage.text)) return;
  shownHeaderMessage = null;
  headerFeedback = "";
  headerFeedbackUntil = 0;
}

function applyLevelMode(): void {
  // Even-numbered levels are night.
  isNight = level % 2 === 0;
  levelBannerUntil = gameplayNow() + 2200;
}

function advanceLevel(): void {
  level++;
  lastRescuedKittenName = null;
  applyLevelMode();
  spawnKittens();
  // Day = Mr. Puppypaws, Night = the Cat Burglar.
  boss = makeBoss(isNight ? "burglar" : "puppy");
  bossReminderQueued = false;
  bossSpeech = createBossSpeechState();
  // Make sure transient gameplay state is fully reset for the new level.
  for (const p of players) endPower(p);
  powerUps.length = 0;
  particles.length = 0;
  floatingScores.length = 0;
  // Auto-spawn one fresh power-up the moment the level begins.
  nextPowerUpSpawnTime = gameplayNow();
  state = "playing";
  kittenSpeech = createKittenSpeechState();
  syncGameplayHelpVisibility();
}

function updateBoss(now: number): void {
  if (!boss || boss.caught || players.length === 0) return;
  boss.bob += 0.15;
  // Spin the puppy carriage wheels in proportion to current speed.
  const speed2 = Math.hypot(boss.vx, boss.vy);
  boss.wheelAngle += speed2 * 0.06;

  // Pick the nearest player to flee from.
  let nearest = players[0];
  let nd = Math.hypot(nearest.x - boss.x, nearest.y - boss.y);
  for (let i = 1; i < players.length; i++) {
    const d = Math.hypot(players[i].x - boss.x, players[i].y - boss.y);
    if (d < nd) { nd = d; nearest = players[i]; }
  }

  boss.wanderTimer--;
  // Re-pick a heading every ~0.25-0.5s so movement zig-zags but stays readable.
  if (boss.wanderTimer <= 0) {
    boss.wanderTimer = 15 + Math.floor(Math.random() * 17);
    const dx = boss.x - nearest.x;
    const dy = boss.y - nearest.y;
    const dl = Math.hypot(dx, dy) || 1;
    // ~10% chance of a sudden burst in any direction (dash).
    const dash = Math.random() < 0.1;
    const fleeWeight = dash ? 0 : 0.5;
    const rx = Math.random() * 2 - 1;
    const ry = Math.random() * 2 - 1;
    const dirX = (dx / dl) * fleeWeight + rx * (1 - fleeWeight);
    const dirY = (dy / dl) * fleeWeight + ry * (1 - fleeWeight);
    const dl2 = Math.hypot(dirX, dirY) || 1;
    const speed = bossCurrentSpeed(boss) * (dash ? 1.6 : 1);
    boss.targetVx = (dirX / dl2) * speed;
    boss.targetVy = (dirY / dl2) * speed;
  }
  // Smoothly steer toward the target so direction changes don't look like teleports.
  boss.vx += (boss.targetVx - boss.vx) * 0.25;
  boss.vy += (boss.targetVy - boss.vy) * 0.25;
  if (boss.vx > 0.05) boss.facing = 1;
  else if (boss.vx < -0.05) boss.facing = -1;

  const inVx = boss.vx;
  const inVy = boss.vy;
  const clipping = now < boss.wallClipUntil;
  let bumpedX = false;
  let bumpedY = false;
  if (clipping) {
    // Wall-phase: clip through buildings, just clamp to the canvas edges.
    boss.x = Math.max(BOSS_RADIUS, Math.min(W - BOSS_RADIUS, boss.x + inVx));
    boss.y = Math.max(BOSS_RADIUS, Math.min(H - BOSS_RADIUS, boss.y + inVy));
  } else {
    const m = moveWithCollision(boss, inVx, inVy, BOSS_RADIUS);
    boss.x = m.x;
    boss.y = m.y;
    boss.vx = m.vx;
    boss.vy = m.vy;
    bumpedX = m.vx === 0 && Math.abs(inVx) > 0.05;
    bumpedY = m.vy === 0 && Math.abs(inVy) > 0.05;
  }
  if (bumpedX || bumpedY) {
    // Hitting a wall enables phase-through + a 1.5x speed boost for 5s.
    boss.wallClipUntil = now + 5000;
    // Snap immediately to a fresh direction biased AWAY from the wall.
    const speed = bossCurrentSpeed(boss);
    const dirX = bumpedX
      ? (inVx > 0 ? -1 : 1) * (0.6 + Math.random() * 0.4)
      : Math.random() * 2 - 1;
    const dirY = bumpedY
      ? (inVy > 0 ? -1 : 1) * (0.6 + Math.random() * 0.4)
      : Math.random() * 2 - 1;
    const dl = Math.hypot(dirX, dirY) || 1;
    const nvx = (dirX / dl) * speed;
    const nvy = (dirY / dl) * speed;
    // Snap velocity AND target so smoothing doesn't drag us back into the wall.
    boss.vx = nvx;
    boss.vy = nvy;
    boss.targetVx = nvx;
    boss.targetVy = nvy;
    boss.wanderTimer = 12 + Math.floor(Math.random() * 12);
    // Brief phase-shift visual cue at the bump location.
    for (let i = 0; i < 6; i++) {
      const angle = Math.random() * Math.PI * 2;
      const sp = 1 + Math.random() * 1.6;
      particles.push({
        x: boss.x,
        y: boss.y,
        vx: Math.cos(angle) * sp,
        vy: Math.sin(angle) * sp - 0.5,
        life: 35,
        maxLife: 35,
        rot: 0,
        vrot: 0,
        scale: 0.6 + Math.random() * 0.4,
        kind: "sparkle",
        color: "#a8e6ff",
      });
    }
  }
  // Suppress an unused-arg lint warning when we don't actually use `now`.
  void now;
}

function makeBoss(kind: BossKind): Boss {
  // Spawn far from any player.
  let bx = W * 0.85;
  let by = H * 0.5;
  for (let attempt = 0; attempt < 30; attempt++) {
    const x = TILE * 1.5 + Math.random() * (W - TILE * 3);
    const y = TILE * 1.5 + Math.random() * (H - TILE * 3);
    if (isBlocked(x, y)) continue;
    const closest = players.reduce(
      (m, p) => Math.min(m, Math.hypot(p.x - x, p.y - y)),
      Infinity,
    );
    if (closest > 220) {
      bx = x;
      by = y;
      break;
    }
  }
  return {
    kind,
    x: bx,
    y: by,
    vx: 0,
    vy: 0,
    targetVx: 0,
    targetVy: 0,
    bob: Math.random() * Math.PI * 2,
    facing: 1,
    hitsTaken: 0,
    invulnUntil: 0,
    caught: false,
    wanderTimer: 0,
    wheelAngle: 0,
    spawnTime: gameplayNow(),
    totalInvulnTime: 0,
    wallClipUntil: 0,
  };
}

function bossCurrentSpeed(b: Boss): number {
  let speed = BOSS_BASE_SPEED * Math.pow(1.8, b.hitsTaken);
  // Wall-phase: 1.5x speed boost while clipping through buildings.
  if (gameplayNow() < b.wallClipUntil) speed *= 1.5;
  return speed;
}

function tryHitBoss(x: number, y: number, sourceRadius: number): boolean {
  if (!boss || boss.caught) return false;
  const now = gameplayNow();
  if (now < boss.invulnUntil) return false;
  if (Math.hypot(boss.x - x, boss.y - y) >= sourceRadius + BOSS_RADIUS) {
    return false;
  }
  boss.hitsTaken++;
  if (boss.hitsTaken >= BOSS_HITS_TO_CATCH) {
    boss.caught = true;
    clearBossReminderFeedback();
    awardPoints(pointsForBoss(boss, now), boss.x, boss.y);
    emitBossCaughtBurst(boss.x, boss.y);
    rescueChime();
    checkLevelComplete();
  } else {
    boss.invulnUntil = now + BOSS_INVULN_MS;
    // Pause scoring decay for the entire i-frame window.
    boss.totalInvulnTime += BOSS_INVULN_MS;
    emitBossHitBurst(boss.x, boss.y);
    // Visible bump in the direction the boss was facing away from the hit.
    const dx = boss.x - x;
    const dy = boss.y - y;
    const dl = Math.hypot(dx, dy) || 1;
    boss.x += (dx / dl) * 14;
    boss.y += (dy / dl) * 14;
    blip(160, 0.18, "square", 0.06);
  }
  return true;
}

function emitBossHitBurst(x: number, y: number): void {
  for (let i = 0; i < 12; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 1 + Math.random() * 2;
    particles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 1,
      life: 50, maxLife: 50,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.18,
      scale: 0.6 + Math.random() * 0.5,
      kind: "star",
      color: ["#ffd166", "#ffe98a", "#ffffff"][Math.floor(Math.random() * 3)],
    });
  }
}

function emitBossCaughtBurst(x: number, y: number): void {
  // Gold + blue stars and dots radiating outward — distinctly "bad guy caught".
  for (let i = 0; i < 18; i++) {
    const angle = (Math.PI * 2 * i) / 18;
    const speed = 1.5 + Math.random() * 2;
    particles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 1.4,
      life: 90, maxLife: 90,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.2,
      scale: 0.9 + Math.random() * 0.6,
      kind: "star",
      color: ["#ffd166", "#ffe98a", "#9bbcff", "#ffffff"][Math.floor(Math.random() * 4)],
    });
  }
  for (let i = 0; i < 22; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 0.6 + Math.random() * 2.2;
    particles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 0.6,
      life: 60, maxLife: 60,
      rot: 0, vrot: 0,
      scale: 0.6 + Math.random() * 0.6,
      kind: "sparkle",
      color: ["#9bbcff", "#cfe2ff", "#ffd166", "#ffffff"][Math.floor(Math.random() * 4)],
    });
  }
}

// --- Render --------------------------------------------------------------

function render(): void {
  if (state !== "playing" && state !== "intermission") clearLastKittenAnnouncement();
  const now = performance.now();
  const pawStretchDueAt = Math.floor(activeLevelPlayMs / PAW_STRETCH_INTERVAL_MS) * PAW_STRETCH_INTERVAL_MS;
  const pawStretchVisible = state === "playing" && pawStretchDueAt >= PAW_STRETCH_INTERVAL_MS &&
    activeLevelPlayMs < pawStretchDueAt + PAW_STRETCH_DURATION_MS;
  const previousRenderAt = lastHeaderRenderAt;
  lastHeaderRenderAt = now;
  if (pawStretchVisible && previousRenderAt !== null && headerFeedback && previousRenderAt < headerFeedbackUntil) {
    headerFeedbackUntil += Math.max(0, now - previousRenderAt);
  }
  if (!pawStretchVisible && now >= headerFeedbackUntil) shownHeaderMessage = null;
  if (!pawStretchVisible && now >= headerFeedbackUntil && queuedHeaderFeedback.length > 0) {
    const next = queuedHeaderFeedback.shift()!;
    headerFeedback = next.text;
    headerFeedbackUntil = now + next.duration;
    shownHeaderMessage = next;
  }
  const showCounts = state === "playing" || state === "intermission";
  if (kittenCountsEl.hidden === showCounts) { kittenCountsEl.hidden = !showCounts; updateResponsiveLayout(); }
  if (showCounts) {
    const counts = countKittens(kittens);
    const prefix = `Rescued: ${counts.rescued} · Remaining: ${counts.remaining}`;
    const label = lastRescuedKittenName ? `${prefix} · ${lastRescuedKittenName} is home!` : prefix;
    if (kittenCountsEl.textContent !== label) { kittenCountsEl.textContent = label; updateResponsiveLayout(); }
  }
  const titleEl = document.getElementById("title");
  const titleText = pawStretchVisible ? "Time for a paw stretch?" : now < headerFeedbackUntil ? headerFeedback : "Super Kitties 🦸‍♀️";
  if (titleEl && titleEl.textContent !== titleText) titleEl.textContent = titleText;
  if (titleEl) {
    titleEl.style.color = pawStretchVisible ? "" : shownHeaderMessage?.look.ink ?? "";
    titleEl.style.fontSize = pawStretchVisible ? "" : shownHeaderMessage?.look.size ?? "";
  }
  const smallTitle = document.getElementById("small-title");
  const smallStatus = document.getElementById("small-status");
  const pauseConfirmationHint = pauseController.confirmingRestart || pauseController.confirmingReturnToTitle ? "Enter confirm · Escape cancel" : "P resume · C countdown · R restart · T title";
  const titleHint = `${titleText} · ${guideOpen || pickerGuideOpen ? "H/Escape close guide" : state === "mode-select" ? "←/→ players · Enter play · H guide" : state === "character-select" ? "←/→ choose · Enter confirm" : pauseOverlay ? pauseConfirmationHint : "P pause"}`;
  const statusHint = `${volumeFeedback && performance.now() < volumeFeedbackUntil ? volumeFeedback : `Music ${volumeLevels.music}% (J/K) · Effects ${volumeLevels.effects}% (U/I)`} · V contrast ${highContrast.enabled ? "On" : "Off"} · F low flash ${lowFlash.enabled ? "On" : "Off"} · M sound ${muted ? "Off" : "On"}`;
  if (smallTitle && smallTitle.textContent !== titleHint) { smallTitle.textContent = titleHint; updateResponsiveLayout(); }
  if (smallStatus && smallStatus.textContent !== statusHint) { smallStatus.textContent = statusHint; updateResponsiveLayout(); }
  if (state === "mode-select") renderModeSelect();
  else if (state === "character-select") renderCharSelect();
  else if (state === "intermission") {
    renderPlaying();
    renderIntermissionOverlay();
  } else if (state === "score-entry") renderScoreEntry();
  else renderPlaying();
  if (pauseOverlay && state === "playing" && !pauseView.held) renderPauseOverlay();
}

function renderPauseOverlay(): void {
  ctx.fillStyle = "rgba(12, 18, 42, 0.58)";
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(12, 18, 42, 0.96)";
  ctx.beginPath();
  const panelHeight = mode === 2 ? 330 : 290;
  const panelTop = H / 2 - (mode === 2 ? 165 : 145);
  ctx.roundRect(W / 2 - 210, panelTop, 420, panelHeight, 20);
  ctx.fill();
  if (pauseCountdown !== null) {
    ctx.font = "bold 96px system-ui, sans-serif";
    ctx.lineWidth = 10;
    ctx.strokeStyle = "#000";
    ctx.strokeText(String(pauseCountdown), W / 2, H / 2 - 8);
    ctx.fillStyle = "#fff";
    ctx.fillText(String(pauseCountdown), W / 2, H / 2 - 8);
  } else {
    ctx.font = "bold 52px system-ui, sans-serif";
    ctx.lineWidth = 8;
    ctx.strokeStyle = "#30204f";
    ctx.strokeText("PAUSED", W / 2, H / 2 - 34);
    ctx.fillStyle = "#fff";
    ctx.fillText("PAUSED", W / 2, H / 2 - 34);
    ctx.font = "bold 20px system-ui, sans-serif";
    ctx.fillStyle = "#ffe38a";
    ctx.fillText(pauseController.confirmingRestart ? "Restart? Enter: yes   Escape: cancel" : pauseController.confirmingReturnToTitle ? "Return to title? Enter: yes   Escape: cancel" : "P: resume   C: countdown   R: restart   T: title", W / 2, H / 2 + 52);
    ctx.font = "16px system-ui, sans-serif";
    ctx.fillText(`${SAVE_PICTURE_KEY.toUpperCase()} save picture`, W / 2, 522);
    ctx.font = "bold 17px system-ui, sans-serif"; ctx.fillStyle = "#fff";
    ctx.fillText(`Music ${volumeLevels.music}% (J/K) · Effects ${volumeLevels.effects}% (U/I)`, W / 2, H / 2 + 75);
    ctx.fillText(`High Contrast ${highContrast.enabled ? "On" : "Off"} (V)`, W / 2, H / 2 + 95);
    ctx.fillText(`Low Flash ${lowFlash.enabled ? "On" : "Off"} (F)`, W / 2, H / 2 + 117);
    ctx.font = `${HOLD_PAUSE_VIEW_HINT_FONT_SIZE}px system-ui, sans-serif`;
    ctx.fillStyle = HOLD_PAUSE_VIEW_HINT_INK;
    ctx.fillText(HOLD_PAUSE_VIEW_HINT, W / 2, HOLD_PAUSE_VIEW_HINT_Y);
  }
  if (mode === 2) {
    const legendY = H / 2 + 145;
    ctx.font = "bold 16px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const [index, marker] of [PLAYER_MARKERS[1], PLAYER_MARKERS[2]].entries()) {
      const cx = W / 2 + (index === 0 ? -65 : 65);
      const cy = legendY;
      ctx.lineWidth = 3;
      ctx.fillStyle = marker.fill;
      ctx.strokeStyle = marker.outline;
      if (marker.shape === "circle") {
        ctx.beginPath(); ctx.arc(cx, cy, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      } else {
        ctx.beginPath(); ctx.moveTo(cx, cy - 10); ctx.lineTo(cx + 10, cy + 9); ctx.lineTo(cx - 10, cy + 9); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#111";
      ctx.fillStyle = "#fff";
      ctx.strokeText(marker.label, cx + 27, cy);
      ctx.fillText(marker.label, cx + 27, cy);
    }
  }
  ctx.restore();
}

function renderIntermissionOverlay(): void {
  const remaining = intermissionEndsAt - gameplayNow();
  const alpha = Math.min(0.7, Math.max(0.3, remaining / INTERMISSION_MS));
  ctx.fillStyle = `rgba(15, 8, 30, ${alpha})`;
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  // Day-to-night uses a moon icon, night-to-day uses a sun icon.
  // We just transitioned FROM the level we just finished; show that level
  // wrapped, and tease the next mode by checking the next-level parity.
  const nextLevel = lastLevelScored + 1;
  const nextIsNight = nextLevel % 2 === 0;
  ctx.fillStyle = "#fff";
  ctx.font = "bold 56px system-ui";
  ctx.fillText(`Level ${lastLevelScored} cleared!`, W / 2, H / 2 - 30);
  ctx.fillStyle = "#ffd0e8";
  ctx.font = "bold 28px system-ui";
  ctx.fillText(
    nextIsNight ? "Night falls… 🌙" : "A new day dawns… ☀️",
    W / 2,
    H / 2 + 30,
  );
}

function renderScoreEntry(): void {
  drawTitleBackground();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  ctx.fillStyle = "#fff";
  ctx.font = "bold 48px system-ui";
  ctx.fillText("YOU DID IT!", W / 2, 70);
  ctx.fillStyle = "#ffd0e8";
  ctx.font = "bold 24px system-ui";
  ctx.fillText(COMPLETED_GAME_MESSAGE, W / 2, 104);

  const finalScore = scoreEntry?.finalScore ?? score;
  ctx.font = "bold 28px system-ui";
  ctx.fillStyle = "#ffd0e8";
  ctx.fillText(`Final score: ${finalScore.toLocaleString()}`, W / 2, 145);

  if (scoreEntry?.isHighScore) {
    const t = motionPreference === "full" ? gameplayNow() / 200 : 0;
    const wobble = 1 + Math.sin(t) * 0.05;
    ctx.save();
    ctx.translate(W / 2, 175);
    ctx.scale(wobble, wobble);
    ctx.fillStyle = "#ffd54f";
    ctx.font = "bold 36px system-ui";
    ctx.fillText("✨ NEW HIGH SCORE! ✨", 0, 0);
    ctx.restore();
  }

  if (scoreEntry && !scoreEntry.submitted) {
    ctx.fillStyle = "#fff";
    ctx.font = "bold 24px system-ui";
    ctx.fillText("Enter your initials:", W / 2, 240);
    // Letter slots.
    const slotW = 70;
    const totalW = slotW * 3 + 20;
    const startX = (W - totalW) / 2;
    for (let i = 0; i < 3; i++) {
      const cx = startX + i * (slotW + 10) + slotW / 2;
      const cy = 310;
      // Box.
      const selected = scoreEntry.cursorPos === i;
      ctx.fillStyle = selected ? "#ff5fb0" : "rgba(255,255,255,0.12)";
      roundRect(cx - slotW / 2, cy - 40, slotW, 80, 12);
      ctx.fill();
      if (selected) {
        ctx.strokeStyle = "#ffd54f";
        ctx.lineWidth = 4;
        roundRect(cx - slotW / 2, cy - 40, slotW, 80, 12);
        ctx.stroke();
      }
      // Letter.
      ctx.fillStyle = "#fff";
      ctx.font = "bold 56px system-ui";
      ctx.fillText(scoreEntry.letters[i], cx, cy);
      // Up/down arrow hints on selected slot.
      if (selected) {
        ctx.fillStyle = "#ffd54f";
        ctx.font = "bold 18px system-ui";
        ctx.fillText("▲", cx, cy - 56);
        ctx.fillText("▼", cx, cy + 56);
      }
    }
    ctx.fillStyle = "#fff";
    ctx.font = "20px system-ui";
    ctx.fillText("← → move  ·  ↑ ↓ change letter  ·  ENTER save", W / 2, 420);
  }

  // Scoreboard panel below.
  const sb = loadScoreboard();
  const list = mode === 1 ? sb.p1 : sb.p2;
  ctx.fillStyle = "#ffd0e8";
  ctx.font = "bold 22px system-ui";
  ctx.fillText(`${mode === 1 ? "1-Player" : "2-Player"} Top Scores`, W / 2, 470);

  ctx.fillStyle = "rgba(0,0,0,0.35)";
  roundRect(W / 2 - 240, 490, 480, 120, 12);
  ctx.fill();

  ctx.font = "16px system-ui";
  ctx.textAlign = "left";
  const top = list.slice(0, 5);
  if (top.length === 0) {
    ctx.fillStyle = "#bbb";
    ctx.textAlign = "center";
    ctx.fillText("(no scores yet — be the first!)", W / 2, 550);
  } else {
    for (let i = 0; i < top.length; i++) {
      const e = top[i];
      const y = 510 + i * 22;
      const justSubmitted =
        scoreEntry?.submitted &&
        e.score === scoreEntry.finalScore &&
        e.name === scoreEntry.letters.join("");
      ctx.fillStyle = justSubmitted ? "#ffd54f" : "#fff";
      ctx.fillText(`${i + 1}.`, W / 2 - 220, y);
      ctx.fillText(e.name, W / 2 - 180, y);
      ctx.textAlign = "right";
      ctx.fillText(e.score.toLocaleString(), W / 2 + 70, y);
      ctx.textAlign = "left";
      ctx.fillStyle = justSubmitted ? "#ffd54f" : "#bbb";
      ctx.fillText(e.date, W / 2 + 100, y);
      ctx.textAlign = "left";
    }
  }
  ctx.textAlign = "center";

  if (scoreEntry?.submitted) {
    ctx.fillStyle = "#fff";
    ctx.font = "20px system-ui";
    ctx.fillText("Press ENTER to play again", W / 2, H - 40);
  }
}

function drawTitleBackground(): void {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, "#1d1556");
  grad.addColorStop(1, "#46226a");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  // drifting sparkles
  for (let i = 0; i < 60; i++) {
    const x = ((i * 137 + (motionPreference === "full" ? gameplayNow() / 50 : 0)) % W + W) % W;
    const y = (i * 89) % H;
    ctx.fillStyle = `rgba(255,255,255,${0.15 + (i % 3) * 0.1})`;
    ctx.beginPath();
    ctx.arc(x, y, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function roundRect(x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawKittenSpeech(kitten: Kitten, line: string): void {
  ctx.save();
  ctx.font = "bold 16px system-ui";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const width = Math.max(92, ctx.measureText(line).width + 24);
  const height = 34;
  const left = Math.max(10, Math.min(W - 10 - width, kitten.x - width / 2));
  const above = kitten.y - 42 - height;
  const top = above >= 10 ? above : Math.min(H - 10 - height - 9, kitten.y + 32);
  roundRect(left, top, width, height, 10);
  ctx.fillStyle = KITTEN_SPEECH_FILL;
  ctx.strokeStyle = KITTEN_SPEECH_EDGE;
  ctx.lineWidth = 2;
  ctx.fill();
  ctx.stroke();
  const tailX = Math.max(left + 15, Math.min(left + width - 15, kitten.x));
  ctx.beginPath();
  if (above >= 10) {
    ctx.moveTo(tailX - 6, top + height - 1);
    ctx.lineTo(tailX, top + height + 8);
    ctx.lineTo(tailX + 6, top + height - 1);
  } else {
    ctx.moveTo(tailX - 6, top + 1);
    ctx.lineTo(tailX, top - 8);
    ctx.lineTo(tailX + 6, top + 1);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = KITTEN_SPEECH_INK;
  ctx.fillText(line, left + width / 2, top + height / 2);
  ctx.restore();
}

function renderModeSelect(): void {
  drawTitleBackground();
  if (guideOpen) { drawKeyboardGuide(); return; }

  const lifetimeRescues = readLifetimeRescues(safeLifetimeRescueStorage());
  if (lifetimeRescues > 0) {
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 18px system-ui";
    ctx.fillStyle = LIFETIME_RESCUES_INK;
    ctx.fillText(`Kittens home safe: ${lifetimeRescues}`, W / 2, LIFETIME_RESCUES_Y);
    ctx.restore();
  }

  let stickerStorage: StorageLike | null = null;
  try { stickerStorage = window.localStorage; } catch { /* Storage can be unavailable. */ }
  drawStickerAlbum(ctx, readEarnedStickers(stickerStorage));

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  ctx.fillStyle = "#fff";
  ctx.font = "bold 64px system-ui";
  drawHoppingTitleLine("SUPER KITTIES", 100, performance.now() - titleVisibleAt);
  ctx.fillStyle = "#ffd0e8";
  ctx.font = "bold 28px system-ui";
  drawHoppingTitleLine("Kitty Rescue!", 150, performance.now() - titleVisibleAt);
  drawTitleTip(ctx, currentTitleTip, W);

  ctx.fillStyle = LINE_INK;
  ctx.font = "bold 18px system-ui";
  ctx.fillText(getTitleGreeting(new Date().getHours()), W / 2, TITLE_GREETING_Y);

  ctx.fillStyle = "#fff";
  ctx.font = "bold 22px system-ui";
  ctx.fillText("How many players?", W / 2, 240);

  const optionsY = H / 2 + 40;
  const labels = ["1 PLAYER", "2 PLAYERS"];
  const xs = [W * 0.3, W * 0.7];
  for (let i = 0; i < 2; i++) {
    const selected = modeSelectIdx === i;
    const cx = xs[i];
    const cy = optionsY;
    ctx.fillStyle = selected ? "#ff5fb0" : "rgba(255,255,255,0.12)";
    roundRect(cx - 130, cy - 50, 260, 100, 16);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = "bold 36px system-ui";
    ctx.fillText(labels[i], cx, cy);
    if (selected) {
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 4;
      roundRect(cx - 130, cy - 50, 260, 100, 16);
      ctx.stroke();
    }
  }

  ctx.fillStyle = "#fff";
  ctx.font = "20px system-ui";
  // Keep both canvas prompts above the fixed DOM footer, including when #help wraps.
  ctx.fillText("← → to choose  ·  ENTER to continue", W / 2, H - 132);
  ctx.fillText("H  ·  KEYBOARD GUIDE", W / 2, H - 96);
  if (titleScoreEntries().length > 0) {
    ctx.fillStyle = "#fff"; ctx.font = "16px system-ui";
    ctx.fillText(TOP_SCORES_HINT, W / 2, TOP_SCORES_HINT_Y);
  }
  drawVolumeStatus();
  ctx.fillStyle = "#fff"; ctx.font = "bold 16px system-ui";
  ctx.fillText(`High Contrast ${highContrast.enabled ? "On" : "Off"} (V)   ·   Low Flash ${lowFlash.enabled ? "On" : "Off"} (F)`, W / 2, H - 42);
}

function drawHoppingTitleLine(text: string, baselineY: number, elapsedMs: number): void {
  const characters = Array.from(text);
  const advances = characters.map(character => ctx.measureText(character).width);
  const width = advances.reduce((total, advance) => total + advance, 0);
  let x = W / 2 - width / 2;
  const baselines = getTitleLetterBaselines(text, baselineY, elapsedMs, motionPreference);
  ctx.textAlign = "left";
  for (let index = 0; index < characters.length; index++) {
    if (characters[index] !== " ") ctx.fillText(characters[index], x, baselines[index]);
    x += advances[index];
  }
  ctx.textAlign = "center";
}

function titleScoreEntries(): ScoreboardEntry[] {
  const board = loadScoreboard();
  return (modeSelectIdx === 0 ? board.p1 : board.p2).slice(0, 5);
}

function captureTopScoresPicture(entries: readonly ScoreboardEntry[]): HTMLCanvasElement {
  const picture = document.createElement("canvas");
  picture.width = 960; picture.height = 640;
  const pictureCtx = picture.getContext("2d")!;
  pictureCtx.fillStyle = "#171b45"; pictureCtx.fillRect(0, 0, 960, 640);
  pictureCtx.textAlign = "center"; pictureCtx.textBaseline = "middle";
  pictureCtx.fillStyle = "#ffd166"; pictureCtx.font = "bold 34px system-ui";
  pictureCtx.fillText("TOP FIVE SCORES", 480, 112);
  pictureCtx.fillStyle = "#cbd4ff"; pictureCtx.font = "18px system-ui";
  pictureCtx.fillText(modeSelectIdx === 0 ? "1 PLAYER" : "2 PLAYERS", 480, 150);
  pictureCtx.fillStyle = "#fff"; pictureCtx.font = "bold 22px system-ui";
  entries.slice(0, 5).forEach((entry, index) => {
    const y = 190 + index * 72;
    pictureCtx.textAlign = "left"; pictureCtx.fillText(`${index + 1}. ${entry.name}`, 230, y);
    pictureCtx.textAlign = "right"; pictureCtx.fillText(entry.score.toLocaleString(), 730, y);
    pictureCtx.textAlign = "center"; pictureCtx.font = "16px system-ui"; pictureCtx.fillStyle = "#cbd4ff";
    pictureCtx.fillText(entry.date, 480, y + 28);
    pictureCtx.font = "bold 22px system-ui"; pictureCtx.fillStyle = "#fff";
  });
  return picture;
}

function downloadPicture(picture: HTMLCanvasElement, filename: string): void {
  picture.toBlob(blob => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = filename; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }, "image/png");
}

function drawVolumeStatus(): void {
  ctx.save(); ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.font = "bold 16px system-ui"; ctx.fillStyle = "#fff";
  ctx.fillText(`Music ${volumeLevels.music}% (J/K)   Effects ${volumeLevels.effects}% (U/I)`, W / 2, H - 66);
  ctx.restore();
}

function drawKeyboardGuide(): void {
  ctx.fillStyle = "rgba(12, 18, 46, 0.88)";
  roundRect(90, 70, W - 180, H - 140, 22); ctx.fill();
  ctx.strokeStyle = "#ffd166"; ctx.lineWidth = 4;
  roundRect(90, 70, W - 180, H - 140, 22); ctx.stroke();
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffe08a"; ctx.font = "bold 38px system-ui"; ctx.fillText("KEYBOARD GUIDE", W / 2, 112);
  ctx.fillStyle = "#fff"; ctx.font = "bold 21px system-ui";
  const rows = [
    "P1 movement     ↑  ↓  ←  →",
    "P2 movement     W  A  S  D",
    "CHOOSE     ← → or A / D",
    "CONFIRM     ENTER or SPACE",
    "POWER     Collect a glowing orb to activate your hero's power",
  ];
  rows.forEach((row, i) => ctx.fillText(row, W / 2, 164 + i * 40));
  ctx.fillStyle = "#ffe08a"; ctx.font = "bold 22px system-ui";
  ctx.fillText("PAUSE CONTROLS", W / 2, 390);
  ctx.fillStyle = "#fff"; ctx.font = "bold 20px system-ui";
  ctx.fillText("P  Pause / resume     ·     C  Start countdown", W / 2, 426);
  ctx.fillText("R  Restart     ·     T  Return to title while paused", W / 2, 462);
  ctx.fillText("H  Toggle gameplay hints during play", W / 2, 498);
  ctx.fillStyle = "#ffd0e8"; ctx.font = "bold 20px system-ui";
  ctx.fillText("H or ESC: close guide", W / 2, H - 102);
}

function renderCharSelect(): void {
  drawTitleBackground();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  ctx.fillStyle = "#fff";
  ctx.font = "bold 36px system-ui";
  ctx.fillText(`PLAYER ${charSelectingPlayer + 1} — Choose your hero!`, W / 2, 70);

  const hint = getSelectionMovementHint(mode === 1 ? "solo" : charSelectingPlayer === 0 ? "coop-first" : "coop-second");
  ctx.fillStyle = "#fff";
  ctx.font = "bold 22px system-ui";
  ctx.fillText(`${hint.text} (${hint.keys.join(" ")}) · R random · 1-5 card`, W / 2, 116);
  ctx.font = "16px system-ui";
  ctx.fillText(`Y Hat: ${HATS[charSelectingPlayer === 0 ? p1HatIndex : p2HatIndex].name}`, 670, 190);
  ctx.font = "bold 18px system-ui";
  ctx.fillText(getHeroPowerDescriptionById(CHARACTERS[charSelectIdx].id), W / 2, 148);
  const capeIndex = charSelectingPlayer === 0 ? p1CapeIndex : p2CapeIndex;
  ctx.fillStyle = "#fff";
  ctx.font = "16px system-ui";
  ctx.fillText(`X Cape: ${capeIndex === 0 ? "Original" : CAPE_COLOURS[capeIndex - 1].name}`, 290, 190);

  const cardW = 150;
  const cardH = 260;
  const gap = 14;
  const totalW = cardW * 5 + gap * 4;
  const startX = (W - totalW) / 2;
  const cardY = (H - cardH) / 2 + 30;

  for (let i = 0; i < CHARACTERS.length; i++) {
    const c = CHARACTERS[i];
    const x = startX + i * (cardW + gap);
    const taken = isCharTaken(i);
    const selected = charSelectIdx === i;

    ctx.fillStyle = taken ? "rgba(0,0,0,0.5)" : "rgba(255,255,255,0.12)";
    roundRect(x, cardY, cardW, cardH, 14);
    ctx.fill();

    if (selected) {
      ctx.shadowColor = "rgba(255, 213, 79, 0.95)";
      ctx.shadowBlur = 22;
      ctx.strokeStyle = "#ffd54f";
      ctx.lineWidth = 5;
      roundRect(x, cardY, cardW, cardH, 14);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    ctx.fillStyle = taken ? "#888" : c.id === "luna" ? "#f2f5ff" : c.suit;
    ctx.shadowColor = c.id === "luna" && !taken ? "rgba(23,43,92,0.95)" : "transparent";
    ctx.shadowBlur = c.id === "luna" && !taken ? 5 : 0;
    ctx.font = "bold 30px system-ui";
    ctx.fillText(c.name, x + cardW / 2, cardY + 36);
    ctx.shadowBlur = 0;

    ctx.save();
    ctx.translate(x + cardW / 2, cardY + cardH / 2 + 30);
    ctx.scale(2.4, 2.4);
    if (taken) ctx.globalAlpha = 0.35;
    const bodyCharacter = taken && mode === 2 && p1CapeIndex !== 0
      ? getCapeColour(c, p1CapeIndex)
      : selected && !taken ? getCapeColour(c, capeIndex) : c;
    drawHeroBody(bodyCharacter, 1);
    const shownPlayer = mode === 2 && taken ? 1 : charSelectingPlayer === 0 ? 1 : 2;
    drawHeroHat(ctx, c, shownPlayer === 1 ? p1HatIndex : p2HatIndex, 0, 0, 1);
    ctx.globalAlpha = 1;
    ctx.restore();

    if (taken) {
      ctx.fillStyle = "#fff";
      ctx.font = "bold 22px system-ui";
      ctx.fillText("TAKEN", x + cardW / 2, cardY + cardH - 28);
    }
  }

  if (mode === 2 && p1Char) {
    ctx.fillStyle = "#ffd0e8";
    ctx.font = "20px system-ui";
    ctx.fillText(`P1 picked ${p1Char.name}`, W / 2, H - 132);
  }
  ctx.fillStyle = "#fff";
  ctx.font = "20px system-ui";
  ctx.fillStyle = "#ffe08a";
  ctx.fillText("Menu navigation: ← → choose · ENTER lock in · ESC back", W / 2, H - 96);
  ctx.fillStyle = "#fff";
  ctx.font = "16px system-ui";
  ctx.fillText(HERO_PICTURE_HINT, W / 2, HERO_PICTURE_HINT_Y);
  drawVolumeStatus();
  if (pickerGuideOpen) drawKeyboardGuide();
}

function renderPlaying(): void {
  if (state !== "playing") {
    lastKittenCue = createLastKittenCueState();
    clearLastKittenAnnouncement();
  }
  const currentGameplayNow = gameplayNow();
  const gameplayDelta = Math.max(0, currentGameplayNow - lastCueGameplayNow);
  lastCueGameplayNow = currentGameplayNow;
  const cue = advanceLastKittenCue(lastKittenCue, {
    active: state === "playing",
    paused: pauseController.paused,
    deltaMs: gameplayDelta,
    players: players.map((player, index) => ({ id: `p${index}`, position: { x: player.x, y: player.y } })),
    kittens: kittens.map(kitten => ({ id: `k${kitten.id}`, position: { x: kitten.x, y: kitten.y }, saved: kitten.saved })),
  });
  lastKittenCue = cue.state;
  updateLastKittenAnnouncement(cue.visible ? cue.direction : null, currentGameplayNow);
  const speech = advanceKittenSpeech(kittenSpeech, {
    active: state === "playing",
    paused: pauseController.paused,
    deltaMs: gameplayDelta,
    kittens: kittens.map(kitten => ({ id: String(kitten.id), x: kitten.x, y: kitten.y, saved: kitten.saved })),
    players: players.map(player => ({ x: player.x, y: player.y })),
  });
  kittenSpeech = speech.state;
  ctx.fillStyle = isNight ? "#16093a" : "#cfeeff";
  ctx.fillRect(0, 0, W, H);
  drawCity();
  if (isNight) drawNightOverlay();

  for (let index = 0; index < players.length; index++) {
    for (const print of getVisiblePawPrints(pawPrintState, `p${index}`, currentGameplayNow)) {
      drawPawPrint(print.x, print.y, print.color, 1 - (currentGameplayNow - print.createdAt) / PAW_PRINT_LIFETIME_MS);
    }
  }

  // Power-up item sits on the ground (under everything else).
  for (const orb of powerUps) drawPowerUp(orb);

  // Bitsy trails go under kittens so a saved kitten can vanish cleanly.
  for (const p of players) {
    if (p.activePower?.kind === "bitsy-trail") drawBitsyTrail(p.activePower.trail);
  }

  // Robot pigs scamper under everyone.
  for (const p of players) {
    if (p.activePower?.kind === "sparks-pigs") {
      for (const pig of p.activePower.pigs) drawPig(pig);
    }
  }

  for (const p of players) {
    if (p.lockedTarget) drawGravityBeam(p, p.lockedTarget);
  }

  for (let index = 0; index < kittens.length; index++) {
    const kitten = kittens[index];
    drawKitten(kitten);
    if (!kitten.saved && isKittenNameVisible(kitten, players)) {
      drawKittenName(KITTEN_NAMES[index] ?? KITTEN_NAMES[index % KITTEN_NAMES.length], kitten);
    }
  }

  // Cat Burglar sits between kittens and heroes so heroes can render over him.
  if (boss) drawBoss(boss);

  // Hero auras render under the hero, the hero on top, then claws above.
  for (const p of players) drawHeroAura(p);
  for (const p of players) drawHero(p);
  const cueMarkerRects: Array<{ x: number; y: number; width: number; height: number }> = [];
  for (const p of players) {
    if (p.activePower?.kind === "ginny-claws") {
      for (const swipe of p.activePower.swipes) drawClawSwipe(swipe);
    }
  }

  for (const pr of particles) drawParticle(pr);
  for (const fs of floatingScores) drawFloatingScore(fs);
  if (speech.visible && speech.line) {
    const kitten = kittens.find(candidate => String(candidate.id) === speech.kittenId && !candidate.saved);
    if (kitten) drawKittenSpeech(kitten, speech.line);
  }

  if (mode === 2) {
    const drawnGroups: Array<{ x: number; y: number; width: number; height: number }> = [];
    players.forEach((player, index) => {
      const marker = PLAYER_MARKERS[(index + 1) as 1 | 2];
      const radius = 34 * heroSizeMultiplier(player);
      const labelWidth = 22;
      const markerSize = 20;
      const gap = 6;
      const placement = placePlayerMarker({
        playerX: player.x - radius,
        playerY: player.y - radius,
        playerWidth: radius * 2,
        playerHeight: radius * 2,
        viewportWidth: W,
        viewportHeight: H,
        labelWidth,
        markerSize,
        gap,
        margin: 10,
      });
      if (!placement) return;
      let markerY = placement.y;
      let markerX = placement.x;
      let markerSide = placement.side;
      const other = players[1 - index];
      if (other) {
        const otherRadius = 34 * heroSizeMultiplier(other);
        const collides = (x: number, y: number) => x < other.x + otherRadius && x + placement.width > other.x - otherRadius && y < other.y + otherRadius && y + placement.height > other.y - otherRadius;
        const outward = player.x < other.x ? "left" : player.x > other.x ? "right" : index === 0 ? "left" : "right";
        const candidates = [
          { x: outward === "left" ? player.x - radius - gap - placement.width : player.x + radius + gap, y: markerY },
          { x: outward === "left" ? player.x + radius + gap : player.x - radius - gap - placement.width, y: markerY },
          ...[-48, 48, -72, 72, -96, 96, -120, 120].map((dy) => ({ x: markerX, y: markerY + dy })),
        ];
        const safe = candidates.find((candidate) => candidate.x >= 10 && candidate.x + placement.width <= W - 10 && candidate.y >= 10 && candidate.y + placement.height <= H - 10 && !collides(candidate.x, candidate.y) && drawnGroups.every((group) => candidate.x + placement.width <= group.x || candidate.x >= group.x + group.width || candidate.y + placement.height <= group.y || candidate.y >= group.y + group.height));
        if (safe) {
          markerX = safe.x;
          markerY = safe.y;
          markerSide = safe.x < player.x ? "left" : "right";
        } else return;
      }
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "bold 14px system-ui";
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#111";
      const labelX = markerSide === "right"
        ? markerX + labelWidth / 2
        : markerX + markerSize + gap + labelWidth / 2;
      ctx.strokeText(marker.label, labelX, markerY + placement.height / 2);
      ctx.fillStyle = "#fff";
      ctx.fillText(marker.label, labelX, markerY + placement.height / 2);
      const shapeX = markerSide === "right" ? markerX + labelWidth + gap : markerX;
      const shapeY = markerY + (placement.height - markerSize) / 2;
      ctx.lineWidth = 3;
      ctx.strokeStyle = marker.outline;
      ctx.fillStyle = marker.fill;
      if (marker.shape === "circle") {
        ctx.beginPath(); ctx.arc(shapeX + markerSize / 2, shapeY + markerSize / 2, markerSize / 2 - 1, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      } else {
        ctx.beginPath(); ctx.moveTo(shapeX + markerSize / 2, shapeY + 1); ctx.lineTo(shapeX + markerSize - 1, shapeY + markerSize - 1); ctx.lineTo(shapeX + 1, shapeY + markerSize - 1); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      drawnGroups.push({ x: markerX, y: markerY, width: placement.width, height: placement.height });
      cueMarkerRects.push(drawnGroups[drawnGroups.length - 1]);
    });
  }
  if (cue.visible && cue.direction) drawLastKittenCue(cue.anchor!, cue.direction, players, cueMarkerRects);

  // Level banner shown briefly at the start of each level.
  if (gameplayNow() < levelBannerUntil) {
    const remaining = levelBannerUntil - gameplayNow();
    const alpha = Math.min(1, remaining / 600);
    ctx.fillStyle = `rgba(0,0,0,${0.45 * alpha})`;
    ctx.fillRect(0, H / 2 - 60, W, 120);
    ctx.fillStyle = `rgba(255, 213, 79, ${alpha})`;
    ctx.font = "bold 48px system-ui";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(formatLevelBanner(level, isNight), W / 2, H / 2);
  }

  // Opening lines appear just after the level banner and use the pause-aware game clock.
  const speechElapsed = currentGameplayNow - playStartedAt;
  if (isHeroSpeechVisible(speechElapsed)) {
    const bubbles = separateHeroSpeechBubbles(players.map((player) => getHeroSpeechBubble({ id: player.character.id, x: player.x, y: player.y }, { width: W, height: H })).filter((bubble) => bubble !== null), { width: W, height: H });
    for (const bubble of bubbles) {
      if (!bubble) continue;
      ctx.save();
      ctx.font = "16px system-ui";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = 2;
      ctx.strokeStyle = BUBBLE_EDGE;
      ctx.fillStyle = BUBBLE_FILL;
      ctx.beginPath();
      ctx.roundRect(bubble.x, bubble.y, bubble.width, bubble.height, 10);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(bubble.tailX - 7, bubble.tailY - 1);
      ctx.lineTo(bubble.tailX, bubble.tailY + 8);
      ctx.lineTo(bubble.tailX + 7, bubble.tailY - 1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#172033";
      ctx.fillText(bubble.text, bubble.x + bubble.width / 2, bubble.y + bubble.height / 2);
      ctx.restore();
    }
  }

  // Level-complete banner: only fires when all kittens (and boss, if any) are done.
  const allDone = kittens.length > 0 && kittens.every((k) => k.saved) && (!boss || boss.caught);
  if (allDone && state !== "intermission") {
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.fillRect(0, H / 2 - 60, W, 120);
    ctx.fillStyle = "#ffd0e8";
    ctx.font = "bold 56px system-ui";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const bossName = boss?.kind === "puppy" ? "Mr. Puppypaws" : "the Cat Burglar";
    ctx.fillText(boss ? `All saved + ${bossName} caught!` : "All kitties saved!", W / 2, H / 2);
  }

  // Small level indicator top-center on canvas.
  ctx.fillStyle = isNight ? "#bcd0ff" : "#1d1556";
  ctx.font = "bold 18px system-ui";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText(`Level ${level} of ${MAX_LEVELS}${isNight ? " 🌙" : " ☀️"}`, W / 2, 8);
}

const CUE_DIRECTION_LABELS: Record<CueDirection, string> = {
  "up": "up",
  "up-right": "up and right",
  "right": "right",
  "down-right": "down and right",
  "down": "down",
  "down-left": "down and left",
  "left": "left",
  "up-left": "up and left",
};

function clearLastKittenAnnouncement(): void {
  lastKittenStatus.textContent = "";
  lastAnnouncedCueDirection = null;
  pendingCueDirection = null;
  lastCueAnnouncementAt = Number.NEGATIVE_INFINITY;
}

function updateLastKittenAnnouncement(direction: CueDirection | null, now: number): void {
  if (!direction) {
    clearLastKittenAnnouncement();
    return;
  }
  if (lastAnnouncedCueDirection === null) {
    announceLastKittenDirection(direction, now);
    return;
  }
  if (direction === lastAnnouncedCueDirection) {
    pendingCueDirection = null;
    return;
  }
  pendingCueDirection = direction;
  if (now - lastCueAnnouncementAt >= 2000) announceLastKittenDirection(pendingCueDirection, now);
}

function announceLastKittenDirection(direction: CueDirection, now: number): void {
  lastAnnouncedCueDirection = direction;
  pendingCueDirection = null;
  lastCueAnnouncementAt = now;
  lastKittenStatus.textContent = `Last kitten: ${CUE_DIRECTION_LABELS[direction]}`;
}

// --- Drawing helpers -----------------------------------------------------

function drawNightOverlay(): void {
  // Deep purple-blue dim across the scene.
  ctx.fillStyle = "rgba(35, 18, 75, 0.62)";
  ctx.fillRect(0, 0, W, H);
  // Moon glow.
  const mx = W - 96;
  const my = 78;
  const glow = ctx.createRadialGradient(mx, my, 8, mx, my, 160);
  glow.addColorStop(0, "rgba(255, 240, 220, 0.55)");
  glow.addColorStop(1, "rgba(255, 240, 220, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(mx, my, 160, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255, 240, 220, 0.95)";
  ctx.beginPath();
  ctx.arc(mx, my, 24, 0, Math.PI * 2);
  ctx.fill();
  // Crescent shadow on the moon — tinted purple to match overlay.
  ctx.fillStyle = "rgba(35, 18, 75, 0.55)";
  ctx.beginPath();
  ctx.arc(mx + 8, my - 4, 22, 0, Math.PI * 2);
  ctx.fill();
  // Twinkling stars across the upper half.
  for (let i = 0; i < 50; i++) {
    const x = (i * 137) % W;
    const y = (i * 89) % Math.floor(H * 0.5);
    const a = motionPreference === "full" ? 0.45 + Math.sin(gameplayNow() / 800 + i) * 0.3 : 0.45;
    ctx.fillStyle = `rgba(255, 235, 255, ${a})`;
    ctx.beginPath();
    ctx.arc(x, y, 1.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBoss(b: Boss): void {
  const now = gameplayNow();
  let nearestDistance = Infinity;
  for (const player of players) nearestDistance = Math.min(nearestDistance, Math.hypot(player.x - b.x, player.y - b.y));
  const speech = advanceBossSpeech(bossSpeech, {
    now,
    kind: b.kind,
    distance: nearestDistance,
    caught: b.caught,
    paused: pauseController.paused,
  });
  bossSpeech = speech.state;
  if (b.caught) return;

  const clipping = now < b.wallClipUntil;
  // Faint cyan ghost glow while phasing.
  if (clipping) {
    const t = (now / 200) % 1;
    const glow = ctx.createRadialGradient(b.x, b.y, 4, b.x, b.y, 50);
    glow.addColorStop(0, lowFlash.enabled ? "rgba(170, 220, 255, 0.5)" : `rgba(170, 220, 255, ${0.45 + Math.sin(t * Math.PI * 2) * 0.15})`);
    glow.addColorStop(1, "rgba(170, 220, 255, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(b.x, b.y, 50, 0, Math.PI * 2);
    ctx.fill();
  }

  // Sprite-specific render in the boss's local frame.
  ctx.save();
  ctx.translate(b.x, b.y + (motionPreference === "full" ? Math.sin(b.bob) * 2 : 0));
  ctx.scale(b.facing, 1);
  ctx.scale(1.7, 1.7);
  const invuln = now < b.invulnUntil;
  const flashing = !lowFlash.enabled && invuln && Math.floor(now / 90) % 2 === 0;
  if (clipping) ctx.globalAlpha = lowFlash.enabled ? 0.62 : 0.55 + Math.sin(now / 90) * 0.1;
  if (highContrast.enabled) {
    if (b.kind === "burglar") drawContrastContours({ kind: "rounded", x: -17, y: -25, width: 39, height: 42, radius: 12 });
    else drawContrastContours({ kind: "rounded", x: -31, y: -18, width: 62, height: 39, radius: 10 });
  }
  if (b.kind === "burglar") drawBurglarSprite(flashing);
  else drawPuppySprite(b, flashing);
  ctx.globalAlpha = 1;
  ctx.restore();

  // Hit indicator: 3 stars above the boss, gold = remaining hits.
  const remaining = BOSS_HITS_TO_CATCH - b.hitsTaken;
  const startX = b.x - (BOSS_HITS_TO_CATCH - 1) * 9;
  for (let i = 0; i < BOSS_HITS_TO_CATCH; i++) {
    drawTinyStar(startX + i * 18, b.y - 50, i < remaining);
  }

  if (speech.bubble) {
    const text = speech.bubble.line;
    ctx.save();
    ctx.font = `bold ${BUBBLE_FONT_SIZE}px sans-serif`;
    const width = ctx.measureText(text).width + 24;
    const height = 30;
    const x = Math.max(width / 2 + 4, Math.min(W - width / 2 - 4, b.x));
    const y = Math.max(height / 2 + 4, b.y - 82);
    ctx.fillStyle = BOSS_BUBBLE_FILL;
    ctx.strokeStyle = BOSS_BUBBLE_EDGE;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x - width / 2, y - height / 2, width, height, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = BUBBLE_INK;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  // "Invulnerable" pulsing ring while in i-frames.
  if (invuln) {
    const t = (now / 220) % 1;
    ctx.strokeStyle = lowFlash.enabled ? "rgba(255, 230, 120, 0.8)" : `rgba(255, 230, 120, ${0.5 + Math.sin(t * Math.PI * 2) * 0.3})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(b.x, b.y, BOSS_RADIUS + 6 + (lowFlash.enabled ? 0 : Math.sin(t * Math.PI * 2) * 4), 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawBurglarSprite(flashing: boolean): void {
  // Body — striped grey.
  ctx.fillStyle = flashing ? "#ffffff" : "#7c8aa6";
  ctx.beginPath();
  ctx.ellipse(0, 4, 14, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  // Stripes on body.
  ctx.fillStyle = "rgba(50, 60, 92, 0.85)";
  ctx.fillRect(-10, 1, 3, 6);
  ctx.fillRect(-2, -1, 3, 7);
  ctx.fillRect(6, 1, 3, 6);
  // Tail.
  ctx.strokeStyle = flashing ? "#ffffff" : "#7c8aa6";
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(11, 2);
  ctx.quadraticCurveTo(20, -4, 16, -10);
  ctx.stroke();
  // Head.
  ctx.fillStyle = flashing ? "#ffffff" : "#a8b3c6";
  ctx.beginPath();
  ctx.arc(0, -6, 11, 0, Math.PI * 2);
  ctx.fill();
  // Subtle face stripes.
  ctx.fillStyle = "rgba(50,60,92,0.4)";
  ctx.fillRect(-9, -10, 2, 4);
  ctx.fillRect(-3, -12, 2, 4);
  ctx.fillRect(7, -10, 2, 4);
  // Ears.
  ctx.fillStyle = flashing ? "#ffffff" : "#7c8aa6";
  ctx.beginPath();
  ctx.moveTo(-9, -12); ctx.lineTo(-4, -18); ctx.lineTo(-3, -10); ctx.closePath();
  ctx.moveTo(9, -12); ctx.lineTo(4, -18); ctx.lineTo(3, -10); ctx.closePath();
  ctx.fill();
  // Beanie hat — sits over the head, covering the ears partially.
  ctx.fillStyle = "#3a6dba";
  ctx.beginPath();
  ctx.ellipse(0, -13, 13, 7, 0, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(-13, -14, 26, 5);
  ctx.fillStyle = "#5a8cd8";
  ctx.fillRect(-13, -10, 26, 2);
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(0, -20, 3, 0, Math.PI * 2);
  ctx.fill();
  // Eye mask.
  ctx.fillStyle = "#1f3a5e";
  ctx.beginPath();
  ctx.moveTo(-12, -8);
  ctx.lineTo(12, -8);
  ctx.lineTo(10, -3);
  ctx.lineTo(2, -2);
  ctx.lineTo(-2, -2);
  ctx.lineTo(-10, -3);
  ctx.closePath();
  ctx.fill();
  // Eyes.
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(-5, -6, 2.2, 0, Math.PI * 2);
  ctx.arc(5, -6, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#000";
  ctx.beginPath();
  ctx.arc(-5, -6, 1.1, 0, Math.PI * 2);
  ctx.arc(5, -6, 1.1, 0, Math.PI * 2);
  ctx.fill();
  // Sneer.
  ctx.strokeStyle = "#3a2a14";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-3, 0); ctx.quadraticCurveTo(0, -1, 3, 0);
  ctx.stroke();
  // Whiskers.
  ctx.strokeStyle = "rgba(255,255,255,0.9)";
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(-4, -1); ctx.lineTo(-11, -2);
  ctx.moveTo(-4,  1); ctx.lineTo(-11,  1);
  ctx.moveTo(4, -1); ctx.lineTo(11, -2);
  ctx.moveTo(4,  1); ctx.lineTo(11,  1);
  ctx.stroke();
}

// Mr. Puppypaws — a fluffy puppy in a baby carriage on wheels.
function drawPuppySprite(b: Boss, flashing: boolean): void {
  // Carriage body (rounded rectangle).
  ctx.fillStyle = flashing ? "#ffffff" : "#f5e8d2";
  roundRect(-22, -6, 44, 18, 6);
  ctx.fill();
  // Lower trim band.
  ctx.fillStyle = "#c9b687";
  ctx.fillRect(-22, 9, 44, 3);

  // Hood (back half) — red with a stripe.
  ctx.fillStyle = flashing ? "#ffffff" : "#d83a4a";
  ctx.beginPath();
  ctx.arc(-9, -6, 14, Math.PI, Math.PI * 2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#a32b3a";
  ctx.fillRect(-23, -8, 28, 2.5);

  // Push handle (curved) on the back.
  ctx.strokeStyle = flashing ? "#ffffff" : "#8a6d4a";
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-22, -2);
  ctx.quadraticCurveTo(-32, -8, -29, -16);
  ctx.stroke();
  ctx.fillStyle = "#5a3a2a";
  ctx.beginPath();
  ctx.arc(-29, -16, 2, 0, Math.PI * 2);
  ctx.fill();

  // Wheels (with rotating spokes).
  for (const wx of [-14, 14]) {
    // Tyre.
    ctx.fillStyle = "#1d1d1d";
    ctx.beginPath();
    ctx.arc(wx, 14, 7, 0, Math.PI * 2);
    ctx.fill();
    // Hub.
    ctx.fillStyle = "#bdbdbd";
    ctx.beginPath();
    ctx.arc(wx, 14, 2.6, 0, Math.PI * 2);
    ctx.fill();
    // Spokes.
    ctx.save();
    ctx.translate(wx, 14);
    ctx.rotate(b.wheelAngle);
    ctx.strokeStyle = "#bdbdbd";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 4;
      ctx.moveTo(Math.cos(a) * -5.5, Math.sin(a) * -5.5);
      ctx.lineTo(Math.cos(a) * 5.5, Math.sin(a) * 5.5);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Mr. Puppypaws peeking out of the carriage (right/front side).
  // Furry head (cream).
  ctx.fillStyle = flashing ? "#ffffff" : "#fff4d6";
  ctx.beginPath();
  ctx.arc(7, -3, 10, 0, Math.PI * 2);
  ctx.fill();
  // Brown patch on head/ears area.
  ctx.fillStyle = flashing ? "#ffffff" : "#a87a4e";
  ctx.beginPath();
  ctx.ellipse(2, -7, 5, 6, -0.5, 0, Math.PI * 2);
  ctx.fill();
  // Floppy ears (left lighter, right darker for depth).
  ctx.fillStyle = flashing ? "#ffffff" : "#b78659";
  ctx.beginPath();
  ctx.ellipse(-1, -2, 4.5, 8, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = flashing ? "#ffffff" : "#8b613b";
  ctx.beginPath();
  ctx.ellipse(14, -1, 4, 7, 0.35, 0, Math.PI * 2);
  ctx.fill();
  // Eyes (big and shiny).
  ctx.fillStyle = "#1a1a1a";
  ctx.beginPath();
  ctx.arc(4, -3, 1.9, 0, Math.PI * 2);
  ctx.arc(10, -3, 1.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(4.6, -3.6, 0.7, 0, Math.PI * 2);
  ctx.arc(10.6, -3.6, 0.7, 0, Math.PI * 2);
  ctx.fill();
  // Nose (dark, rounded).
  ctx.fillStyle = "#1a1a1a";
  ctx.beginPath();
  ctx.ellipse(7, 0, 1.6, 1.2, 0, 0, Math.PI * 2);
  ctx.fill();
  // Mouth — small open smile with tongue.
  ctx.strokeStyle = "#3a2a14";
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(7, 1.5);
  ctx.quadraticCurveTo(5, 3, 4, 2);
  ctx.moveTo(7, 1.5);
  ctx.quadraticCurveTo(9, 3, 10, 2);
  ctx.stroke();
  ctx.fillStyle = "#ff8aa3";
  ctx.beginPath();
  ctx.ellipse(7, 2.6, 1.2, 0.6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Red bow tie under the chin.
  ctx.fillStyle = "#d83a4a";
  ctx.beginPath();
  ctx.moveTo(7, 5);
  ctx.lineTo(2, 7.5);
  ctx.lineTo(2, 10);
  ctx.lineTo(7, 7.5);
  ctx.lineTo(12, 10);
  ctx.lineTo(12, 7.5);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#a32b3a";
  ctx.fillRect(6, 6, 2, 3);
}

function drawFloatingScore(fs: FloatingScore): void {
  const a = Math.min(1, fs.life / fs.maxLife);
  ctx.font = "bold 18px system-ui";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = `rgba(255, 220, 100, ${a})`;
  ctx.strokeStyle = `rgba(60, 30, 0, ${a})`;
  ctx.lineWidth = 3;
  const text = `+${fs.amount.toLocaleString()}`;
  ctx.strokeText(text, fs.x, fs.y);
  ctx.fillText(text, fs.x, fs.y);
}

function drawTinyStar(cx: number, cy: number, filled: boolean): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = filled ? "#ffd166" : "rgba(120, 130, 160, 0.5)";
  ctx.strokeStyle = "rgba(0,0,0,0.5)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (Math.PI * 2 * i) / 10 - Math.PI / 2;
    const r = i % 2 === 0 ? 6 : 2.5;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawCity(): void {
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const t = map[r][c];
      const x = c * TILE;
      const y = r * TILE;
      if (t === 0) {
        ctx.fillStyle = (r + c) % 2 === 0 ? "#9be29b" : "#84d488";
        ctx.fillRect(x, y, TILE, TILE);
        if ((r * 3 + c * 5) % 7 === 0) {
          ctx.fillStyle = "#fff";
          ctx.beginPath();
          ctx.arc(x + 16, y + 22, 2, 0, Math.PI * 2);
          ctx.arc(x + 44, y + 48, 2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#ffd166";
          ctx.beginPath();
          ctx.arc(x + 30, y + 38, 2, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (t === 2) {
        ctx.fillStyle = "#e9dec1";
        ctx.fillRect(x, y, TILE, TILE);
        ctx.fillStyle = "#d6c79f";
        ctx.fillRect(x + 4, y + 4, TILE - 8, TILE - 8);
        ctx.fillStyle = "#f1ead2";
        ctx.fillRect(x + 10, y + 10, TILE - 20, TILE - 20);
      } else if (t === 1) {
        const palette = (r * 7 + c * 13) % 6;
        const colors = ["#e57aa8", "#f0a04b", "#7ec8ff", "#bba2ff", "#ffd166", "#86e3a3"];
        ctx.fillStyle = colors[palette];
        ctx.fillRect(x + 6, y + 16, TILE - 12, TILE - 22);
        ctx.fillStyle = "#7a4f3a";
        ctx.beginPath();
        ctx.moveTo(x + 2, y + 22);
        ctx.lineTo(x + TILE / 2, y + 4);
        ctx.lineTo(x + TILE - 2, y + 22);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#5a3a2a";
        ctx.fillRect(x + TILE / 2 - 6, y + TILE - 18, 12, 12);
        ctx.fillStyle = "#fffbe6";
        ctx.fillRect(x + 12, y + 26, 12, 10);
        ctx.fillRect(x + TILE - 24, y + 26, 12, 10);
        ctx.strokeStyle = "rgba(0,0,0,0.3)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x + 18, y + 26); ctx.lineTo(x + 18, y + 36);
        ctx.moveTo(x + 12, y + 31); ctx.lineTo(x + 24, y + 31);
        ctx.moveTo(x + TILE - 18, y + 26); ctx.lineTo(x + TILE - 18, y + 36);
        ctx.moveTo(x + TILE - 24, y + 31); ctx.lineTo(x + TILE - 12, y + 31);
        ctx.stroke();
      }
    }
  }
}

// Draws the hero shape centered at the current ctx origin, no translate.
// Used by drawHero (in-game) and the character-select cards.
function drawHeroBody(c: Character, facing: 1 | -1, bobY = 0): void {
  ctx.save();
  ctx.translate(0, bobY);
  ctx.scale(facing, 1);

  // Cape.
  ctx.fillStyle = c.cape;
  ctx.beginPath();
  ctx.moveTo(-6, -8);
  ctx.lineTo(-26, 6);
  ctx.lineTo(-22, 22);
  ctx.lineTo(-4, 14);
  ctx.closePath();
  ctx.fill();

  // Body suit.
  ctx.fillStyle = c.suit;
  ctx.beginPath();
  ctx.ellipse(0, 6, 18, 16, 0, 0, Math.PI * 2);
  ctx.fill();

  // Belt accent.
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.fillRect(-16, 12, 32, 3);

  // Heart emblem.
  ctx.fillStyle = c.emblem;
  ctx.beginPath();
  ctx.arc(-3, 6, 3, 0, Math.PI * 2);
  ctx.arc(3, 6, 3, 0, Math.PI * 2);
  ctx.moveTo(-6, 7);
  ctx.lineTo(0, 13);
  ctx.lineTo(6, 7);
  ctx.closePath();
  ctx.fill();

  // Head.
  ctx.fillStyle = c.fur;
  ctx.beginPath();
  ctx.arc(0, -10, 16, 0, Math.PI * 2);
  ctx.fill();

  // Ears outer.
  ctx.fillStyle = c.fur;
  ctx.beginPath();
  ctx.moveTo(-14, -18); ctx.lineTo(-6, -28); ctx.lineTo(-4, -16); ctx.closePath();
  ctx.moveTo(14, -18); ctx.lineTo(6, -28); ctx.lineTo(4, -16); ctx.closePath();
  ctx.fill();
  // Inner ear.
  ctx.fillStyle = c.innerEar;
  ctx.beginPath();
  ctx.moveTo(-11, -19); ctx.lineTo(-7, -24); ctx.lineTo(-6, -18); ctx.closePath();
  ctx.moveTo(11, -19); ctx.lineTo(7, -24); ctx.lineTo(6, -18); ctx.closePath();
  ctx.fill();

  // Mask.
  ctx.fillStyle = c.mask;
  ctx.beginPath();
  ctx.moveTo(-13, -12);
  ctx.lineTo(13, -12);
  ctx.lineTo(11, -6);
  ctx.lineTo(2, -4);
  ctx.lineTo(-2, -4);
  ctx.lineTo(-11, -6);
  ctx.closePath();
  ctx.fill();

  // Eyes.
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(-6, -9, 2.4, 0, Math.PI * 2);
  ctx.arc(6, -9, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#000";
  ctx.beginPath();
  ctx.arc(-6, -9, 1.1, 0, Math.PI * 2);
  ctx.arc(6, -9, 1.1, 0, Math.PI * 2);
  ctx.fill();

  // Nose.
  ctx.fillStyle = "#ff3d8a";
  ctx.beginPath();
  ctx.moveTo(-2, -3);
  ctx.lineTo(2, -3);
  ctx.lineTo(0, -1);
  ctx.closePath();
  ctx.fill();

  // Mouth.
  ctx.strokeStyle = "#5a2200";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, -1);
  ctx.quadraticCurveTo(-3, 2, -5, 0);
  ctx.moveTo(0, -1);
  ctx.quadraticCurveTo(3, 2, 5, 0);
  ctx.stroke();

  // Whiskers.
  ctx.strokeStyle = c.whisker;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-6, -2); ctx.lineTo(-14, -3);
  ctx.moveTo(-6, -1); ctx.lineTo(-14, 0);
  ctx.moveTo(6, -2); ctx.lineTo(14, -3);
  ctx.moveTo(6, -1); ctx.lineTo(14, 0);
  ctx.stroke();

  // Tail.
  ctx.strokeStyle = c.fur;
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-14, 8);
  ctx.quadraticCurveTo(-26, -4, -22, -16);
  ctx.stroke();

  ctx.restore();
}

function drawPawPrint(x: number, y: number, color: string, opacity: number): void {
  const size = PAW_PRINT_SIZE;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, opacity)) * 0.75;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y + size * 0.2, size * 0.42, size * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();
  for (const [toeX, toeY] of [[-0.36, -0.28], [-0.12, -0.48], [0.16, -0.46], [0.4, -0.22]]) {
    ctx.beginPath();
    ctx.ellipse(x + toeX * size, y + toeY * size, size * 0.13, size * 0.17, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawHero(h: Hero): void {
  ctx.save();
  ctx.translate(h.x, h.y);
  const size = heroSizeMultiplier(h);
  if (size !== 1) ctx.scale(size, size);
  if (highContrast.enabled) drawContrastContours({ kind: "rounded", x: -30, y: -31, width: 60, height: 55, radius: 20 });
  drawHeroBody(h.character, h.facing, motionPreference === "full" ? Math.sin(h.bounce) * 2 : 0);
  const playerIndex = players.indexOf(h);
  drawHeroHat(ctx, h.character, playerIndex === 1 ? p2HatIndex : p1HatIndex, 0, 0, 1);
  ctx.restore();
}

function drawLastKittenCue(anchor: Vec, direction: CueDirection, activePlayers: readonly Hero[], markerRects: readonly { x: number; y: number; width: number; height: number }[]): void {
  const angles: Record<CueDirection, number> = {
    right: 0,
    "down-right": Math.PI / 4,
    down: Math.PI / 2,
    "down-left": (3 * Math.PI) / 4,
    left: Math.PI,
    "up-left": (-3 * Math.PI) / 4,
    up: -Math.PI / 2,
    "up-right": -Math.PI / 4,
  };
  const angle = angles[direction];
  const size = 16;
  const margin = 4;
  const heroRadii = activePlayers.map(player => 34 * heroSizeMultiplier(player) + size + 8);
  const candidates = [
    ...[48, 72, 100, 132, 168, 208].flatMap(radius => [0, 1, 2, 3, 4, 5, 6, 7].map(octant => ({ x: anchor.x + Math.cos(octant * Math.PI / 4) * radius, y: anchor.y + Math.sin(octant * Math.PI / 4) * radius }))),
  ];
  const overlaps = (x: number, y: number, rect: { x: number; y: number; width: number; height: number }) =>
    x - size < rect.x + rect.width && x + size > rect.x && y - size < rect.y + rect.height && y + size > rect.y;
  const point = candidates.find(candidate =>
    candidate.x - size >= margin && candidate.x + size <= W - margin &&
    candidate.y - size >= margin && candidate.y + size <= H - margin &&
    activePlayers.every((player, index) => Math.hypot(candidate.x - player.x, candidate.y - player.y) >= heroRadii[index]) &&
    markerRects.every(rect => !overlaps(candidate.x, candidate.y, rect)),
  );
  if (!point) return;

  ctx.save();
  ctx.translate(point.x, point.y);
  ctx.fillStyle = "rgba(20, 35, 65, 0.9)";
  ctx.beginPath();
  ctx.arc(0, 0, size, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.rotate(angle);
  ctx.fillStyle = "#ffe66d";
  ctx.beginPath();
  ctx.moveTo(10, 0);
  ctx.lineTo(-5, -8);
  ctx.lineTo(-5, -3);
  ctx.lineTo(-12, -3);
  ctx.lineTo(-12, 3);
  ctx.lineTo(-5, 3);
  ctx.lineTo(-5, 8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawKitten(k: Kitten): void {
  if (k.saved) return;

  // Gravity-pulse aura.
  if (k.held) {
    const t = motionPreference === "full" ? gameplayNow() / 700 : 0;
    for (const offset of [0, 0.5]) {
      const phase = (t + offset) % 1;
      const radius = 22 + phase * 30;
      const alpha = (1 - phase) * 0.45;
      ctx.strokeStyle = `rgba(190, 110, 255, ${alpha})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(k.x, k.y, radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    const glow = ctx.createRadialGradient(k.x, k.y, 0, k.x, k.y, 30);
    glow.addColorStop(0, "rgba(190, 110, 255, 0.22)");
    glow.addColorStop(1, "rgba(190, 110, 255, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(k.x, k.y, 30, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.save();
  const facing: 1 | -1 = k.vx < -0.05 ? -1 : 1;
  const bob = motionPreference === "full" ? Math.sin(k.wiggle) * 2 : 0;
  ctx.translate(k.x, k.y + bob);
  ctx.scale(facing, 1);
  ctx.scale(1.45, 1.45);
  if (highContrast.enabled) drawContrastContours({ kind: "rounded", x: -20, y: -19, width: 40, height: 39, radius: 14 });

  ctx.fillStyle = k.color;
  ctx.beginPath();
  ctx.ellipse(0, 4, 14, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = k.color;
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(11, 2);
  ctx.quadraticCurveTo(20, -4, 16, -10);
  ctx.stroke();
  ctx.fillStyle = k.color;
  ctx.beginPath();
  ctx.arc(0, -6, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-9, -12); ctx.lineTo(-4, -18); ctx.lineTo(-3, -10); ctx.closePath();
  ctx.moveTo(9, -12); ctx.lineTo(4, -18); ctx.lineTo(3, -10); ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#ff9fc7";
  ctx.beginPath();
  ctx.moveTo(-7, -12); ctx.lineTo(-5, -16); ctx.lineTo(-4, -11); ctx.closePath();
  ctx.moveTo(7, -12); ctx.lineTo(5, -16); ctx.lineTo(4, -11); ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#222";
  ctx.beginPath();
  ctx.arc(-4, -6, 2.2, 0, Math.PI * 2);
  ctx.arc(4, -6, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(-3.2, -6.8, 0.8, 0, Math.PI * 2);
  ctx.arc(4.8, -6.8, 0.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ff7aa8";
  ctx.beginPath();
  ctx.moveTo(-1.5, -3);
  ctx.lineTo(1.5, -3);
  ctx.lineTo(0, -1.5);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#5a2200";
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(0, -1.5);
  ctx.quadraticCurveTo(-2, 0, -3, -1);
  ctx.moveTo(0, -1.5);
  ctx.quadraticCurveTo(2, 0, 3, -1);
  ctx.stroke();
  ctx.strokeStyle = "rgba(0,0,0,0.4)";
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(-4, -3); ctx.lineTo(-10, -3);
  ctx.moveTo(-4, -2); ctx.lineTo(-10, -1);
  ctx.moveTo(4, -3); ctx.lineTo(10, -3);
  ctx.moveTo(4, -2); ctx.lineTo(10, -1);
  ctx.stroke();

  ctx.restore();

  ctx.save();
  ctx.translate(k.x + 18, k.y - 28 + (motionPreference === "full" ? Math.sin(k.wiggle * 1.2) * 2 : 0));
  drawHeart(0, 0, 0, 0.55, "#ff7ab8");
  ctx.restore();
}

function drawKittenName(name: string, kitten: Kitten): void {
  const bob = motionPreference === "full" ? Math.sin(kitten.wiggle) * 2 : 0;
  const y = kitten.y + bob - 34;
  ctx.save();
  ctx.font = "16px system-ui";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const width = ctx.measureText(name).width + 16;
  const height = 24;
  const left = Math.max(0, Math.min(kitten.x - width / 2, W - width));
  const top = y - height / 2 < 0
    ? Math.max(0, kitten.y + bob + 18 - height / 2)
    : Math.min(y - height / 2, H - height);
  const labelX = left + width / 2;
  const labelY = top + height / 2;
  const radius = 7;
  ctx.beginPath();
  ctx.roundRect(left, top, width, height, radius);
  ctx.fillStyle = "#fff4bd";
  ctx.fill();
  ctx.strokeStyle = "#49366f";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = "#172033";
  ctx.fillText(name, labelX, labelY);
  ctx.restore();
}

function drawHeart(x: number, y: number, rot: number, scale: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(scale, scale);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, 4);
  ctx.bezierCurveTo(-12, -6, -8, -14, 0, -8);
  ctx.bezierCurveTo(8, -14, 12, -6, 0, 4);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.6)";
  ctx.beginPath();
  ctx.ellipse(-3, -6, 1.6, 2.2, 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawStar(x: number, y: number, rot: number, scale: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(scale, scale);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (Math.PI * 2 * i) / 10 - Math.PI / 2;
    const r = i % 2 === 0 ? 7 : 3;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawGravityBeam(from: Vec, to: Vec): void {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return;
  const angle = Math.atan2(dy, dx);

  ctx.save();
  ctx.translate(from.x, from.y);
  ctx.rotate(angle);

  const t = motionPreference === "full" ? gameplayNow() / 180 : 0;
  const freq = 0.085;
  const amp = 9;
  const steps = Math.max(24, Math.floor(dist / 3));

  const halo = ctx.createLinearGradient(0, 0, dist, 0);
  halo.addColorStop(0.0, "rgba(170, 110, 255, 0.0)");
  halo.addColorStop(0.2, "rgba(170, 110, 255, 0.35)");
  halo.addColorStop(0.8, "rgba(170, 110, 255, 0.35)");
  halo.addColorStop(1.0, "rgba(170, 110, 255, 0.0)");
  ctx.strokeStyle = halo;
  ctx.lineWidth = 18;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(dist, 0);
  ctx.stroke();

  ctx.shadowColor = "rgba(190, 110, 255, 0.95)";
  ctx.shadowBlur = 14;

  ctx.strokeStyle = "rgba(214, 168, 255, 0.95)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const x = (i / steps) * dist;
    const y = motionPreference === "full" ? Math.sin(x * freq - t) * amp : 0;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  ctx.strokeStyle = "rgba(168, 110, 240, 0.95)";
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const x = (i / steps) * dist;
    const y = motionPreference === "full" ? Math.sin(x * freq - t + Math.PI) * amp : 0;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  ctx.shadowBlur = 0;

  const spacing = Math.PI / freq;
  let firstCross = (t % Math.PI) / freq;
  if (firstCross < 0) firstCross += spacing;
  for (let x = firstCross; x < dist; x += spacing) {
    const pulse = motionPreference === "full" ? 0.7 + Math.sin(t * 3 + x * 0.05) * 0.3 : 0.7;
    ctx.fillStyle = `rgba(240, 215, 255, ${pulse})`;
    ctx.beginPath();
    ctx.arc(x, 0, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawParticle(p: Particle): void {
  const a = Math.max(0, Math.min(1, p.life / p.maxLife));
  ctx.globalAlpha = a;
  if (p.kind === "heart") drawHeart(p.x, p.y, p.rot, p.scale, p.color);
  else if (p.kind === "star") drawStar(p.x, p.y, p.rot, p.scale, p.color);
  else {
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.5 * p.scale, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// --- Power-up rendering --------------------------------------------------

function drawPowerUp(p: PowerUp): void {
  const t = motionPreference === "full" ? gameplayNow() / 300 : 0;
  const pulse = lowFlash.enabled ? 1 : 1 + Math.sin(t) * 0.12;
  const cx = p.x;
  const cy = p.y + (lowFlash.enabled ? 0 : Math.sin(t * 0.7) * 4);
  if (highContrast.enabled) drawContrastContours({ kind: "circle", x: cx, y: cy, radius: 16 });

  // Outer halo.
  const halo = ctx.createRadialGradient(cx, cy, 0, cx, cy, 44 * pulse);
  halo.addColorStop(0, "rgba(255, 230, 130, 0.55)");
  halo.addColorStop(0.5, "rgba(255, 180, 220, 0.25)");
  halo.addColorStop(1, "rgba(255, 180, 220, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, 44 * pulse, 0, Math.PI * 2);
  ctx.fill();

  // Sphere.
  const ball = ctx.createRadialGradient(cx - 4, cy - 4, 1, cx, cy, 16);
  ball.addColorStop(0, "#fff7d0");
  ball.addColorStop(0.4, "#ffd166");
  ball.addColorStop(1, "#ff5fb0");
  ctx.fillStyle = ball;
  ctx.beginPath();
  ctx.arc(cx, cy, 16, 0, Math.PI * 2);
  ctx.fill();

  // Star points spinning around it.
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI * 2 * i) / 6 + (lowFlash.enabled ? 0 : t);
    const r1 = 18;
    const r2 = 26 + (lowFlash.enabled ? 0 : Math.sin(t * 2 + i) * 3);
    const x1 = cx + Math.cos(a) * r1;
    const y1 = cy + Math.sin(a) * r1;
    const x2 = cx + Math.cos(a) * r2;
    const y2 = cy + Math.sin(a) * r2;
    ctx.strokeStyle = "rgba(255, 240, 150, 0.9)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  if (lowFlash.enabled) {
    ctx.strokeStyle = "#fff8d8"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, 16, 0, Math.PI * 2); ctx.stroke();
  }
}

type ContrastContour = { kind: "rounded"; x: number; y: number; width: number; height: number; radius: number } | { kind: "circle"; x: number; y: number; radius: number };
function drawContrastContours(shape: ContrastContour): void {
  ctx.save(); ctx.lineJoin = "round";
  if (shape.kind === "circle") {
    for (const contour of [{ color: "#111827", radius: shape.radius + 5, width: 1.5 }, { color: "#fff", radius: shape.radius + 2, width: 1.5 }]) {
      ctx.strokeStyle = contour.color; ctx.lineWidth = contour.width; ctx.beginPath(); ctx.arc(shape.x, shape.y, contour.radius, 0, Math.PI * 2); ctx.stroke();
    }
  } else {
    for (const contour of [{ color: "#111827", expand: 2, width: 4 }, { color: "#fff", expand: 0, width: 2 }]) {
      ctx.strokeStyle = contour.color; ctx.lineWidth = contour.width; ctx.beginPath(); ctx.roundRect(shape.x - contour.expand, shape.y - contour.expand, shape.width + contour.expand * 2, shape.height + contour.expand * 2, shape.radius + contour.expand); ctx.stroke();
    }
  }
  ctx.restore();
}

const TRAIL_COLORS = ["#ff7ab8", "#ffd166", "#fff3a3", "#7ec8ff", "#cdb6ff"];

function drawBitsyTrail(trail: TrailPoint[]): void {
  const now = gameplayNow();
  for (let i = 0; i < trail.length; i++) {
    const pt = trail[i];
    const age = now - pt.time;
    const a = Math.max(0, 1 - age / BITSY_TRAIL_LIFETIME_MS);
    if (a <= 0) continue;
    // Nyan-style stripes — small horizontal bar of pastel colors.
    const radius = 14 + a * 4;
    for (let band = 0; band < TRAIL_COLORS.length; band++) {
      const offset = (band - (TRAIL_COLORS.length - 1) / 2) * 4;
      ctx.fillStyle = TRAIL_COLORS[band] + alphaHex(a * 0.85);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y + offset, radius * 0.42, 0, Math.PI * 2);
      ctx.fill();
    }
    // sparkle dots near recent points
    if (i % 3 === 0 && a > 0.4) {
      ctx.fillStyle = `rgba(255,255,255,${a})`;
      ctx.beginPath();
      ctx.arc(pt.x + (i % 7) - 3, pt.y - 12, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function alphaHex(a: number): string {
  const v = Math.max(0, Math.min(255, Math.round(a * 255)));
  return v.toString(16).padStart(2, "0");
}

function drawClawSwipe(s: ClawSwipe): void {
  const now = gameplayNow();
  const age = now - s.startTime;
  const t = Math.min(1, age / s.lifetime);
  // Keep the existing impact fade when Low Flash is off. With Low Flash on,
  // build the stripes in gently before following the same lifetime fade.
  const alpha = lowFlash.enabled
    ? 0.28 * Math.min(1, Math.max(0, age / 300)) * Math.pow(1 - t, 1.4)
    : Math.pow(1 - t, 1.4);
  // Reach grows quickly to full extension, then holds.
  const reach = GINNY_CLAW_RADIUS * Math.min(1, t * 4);

  ctx.save();
  ctx.translate(s.x, s.y);

  // The X is two crossed diagonal slash sets. Each set is drawn in its own
  // rotated frame using the same slab-and-bars pattern.
  drawSlashStripe(reach, alpha, Math.PI / 4);  // \ diagonal
  drawSlashStripe(reach, alpha, -Math.PI / 4); // / diagonal

  ctx.restore();
}

function drawSlashStripe(reach: number, alpha: number, rotation: number): void {
  ctx.save();
  ctx.rotate(rotation);

  // Soft pink slab fills the space between the bars so it reads as a
  // continuous slash rather than a few thin lines.
  const slabGrad = ctx.createLinearGradient(-reach, 0, reach, 0);
  slabGrad.addColorStop(0.0, "rgba(255, 90, 130, 0)");
  slabGrad.addColorStop(0.2, `rgba(255, 130, 160, ${alpha * 0.45})`);
  slabGrad.addColorStop(0.5, `rgba(255, 150, 180, ${alpha * 0.6})`);
  slabGrad.addColorStop(0.8, `rgba(255, 130, 160, ${alpha * 0.45})`);
  slabGrad.addColorStop(1.0, "rgba(255, 90, 130, 0)");
  ctx.fillStyle = slabGrad;
  ctx.fillRect(-reach, -32, reach * 2, 64);

  ctx.shadowColor = `rgba(255, 80, 110, ${alpha})`;
  ctx.shadowBlur = lowFlash.enabled ? 0 : 14;

  const bars = [-22, -7, 7, 22];
  for (const y of bars) {
    ctx.strokeStyle = `rgba(255, 250, 250, ${alpha})`;
    ctx.lineWidth = 9;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-reach, y);
    ctx.lineTo(reach, y);
    ctx.stroke();
    ctx.strokeStyle = `rgba(255, 90, 130, ${alpha})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-reach, y);
    ctx.lineTo(reach, y);
    ctx.stroke();
  }

  ctx.shadowBlur = 0;
  ctx.restore();
}

function drawPig(pig: Pig): void {
  ctx.save();
  ctx.translate(pig.x, pig.y + (motionPreference === "full" ? Math.sin(pig.bob) * 1.5 : 0));
  // Face direction by velocity.
  const facing = pig.vx < 0 ? -1 : 1;
  ctx.scale(facing, 1);
  // 20% larger pig sprite.
  ctx.scale(1.2, 1.2);

  // Body — soft pink robot belly.
  ctx.fillStyle = "#f7c2ec";
  ctx.beginPath();
  ctx.ellipse(0, 4, 14, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  // Belly plate.
  ctx.fillStyle = "#fde2f6";
  ctx.beginPath();
  ctx.ellipse(0, 6, 8, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Legs (4 stubs).
  ctx.fillStyle = "#c585bb";
  for (const lx of [-9, -3, 3, 9]) {
    ctx.fillRect(lx - 2, 11, 4, 5);
  }
  // Head — blue robot face.
  ctx.fillStyle = "#7ec8ff";
  ctx.beginPath();
  ctx.arc(0, -4, 9, 0, Math.PI * 2);
  ctx.fill();
  // Floppy pink ears.
  ctx.fillStyle = "#f7a3e3";
  ctx.beginPath();
  ctx.ellipse(-7, -7, 4, 6, -0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(7, -7, 4, 6, 0.4, 0, Math.PI * 2);
  ctx.fill();
  // Snout.
  ctx.fillStyle = "#ffaecd";
  ctx.beginPath();
  ctx.ellipse(0, -1, 4.5, 3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#5a3742";
  ctx.beginPath();
  ctx.arc(-1.4, -1, 0.6, 0, Math.PI * 2);
  ctx.arc(1.4, -1, 0.6, 0, Math.PI * 2);
  ctx.fill();
  // Eyes.
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(-3, -5, 1.6, 0, Math.PI * 2);
  ctx.arc(3, -5, 1.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#000";
  ctx.beginPath();
  ctx.arc(-3, -5, 0.8, 0, Math.PI * 2);
  ctx.arc(3, -5, 0.8, 0, Math.PI * 2);
  ctx.fill();
  // Robot antenna.
  ctx.strokeStyle = "#888";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, -13);
  ctx.lineTo(0, -16);
  ctx.stroke();
  ctx.fillStyle = "#fff52a";
  ctx.beginPath();
  ctx.arc(0, -17, 1.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawHeroAura(h: Hero): void {
  if (!h.activePower) return;
  // Buddy's blitzball gets its own big purple pulsing render.
  if (h.activePower.kind === "buddy-grow") {
    drawBuddyBlitzball(h);
    return;
  }
  const t = gameplayNow() / 350;
  let baseR: number;
  let color: string;
  let glowAlpha: number;
  let pulseAmp = 0.08;
  switch (h.activePower.kind) {
    case "moonlight":
      baseR = 56;
      color = "190, 210, 255";
      glowAlpha = 0.55;
      pulseAmp = 0.28;
      break;
    case "bitsy-trail":
      baseR = 32;
      color = "180, 240, 255";
      glowAlpha = 0.35;
      break;
    case "ginny-claws":
      baseR = 34;
      color = "255, 90, 130";
      glowAlpha = 0.45;
      break;
    case "sparks-pigs":
      baseR = 44;
      color = "255, 215, 70";
      glowAlpha = 0.65;
      pulseAmp = 0.22;
      break;
  }
  const pulse = lowFlash.enabled ? 1 : 1 + Math.sin(t) * pulseAmp;
  const r = baseR * pulse;
  const grad = ctx.createRadialGradient(h.x, h.y, 0, h.x, h.y, r);
  grad.addColorStop(0, `rgba(${color}, ${glowAlpha})`);
  grad.addColorStop(1, `rgba(${color}, 0)`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(h.x, h.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = `rgba(${color}, ${lowFlash.enabled ? 0.7 : 0.4 + Math.sin(t * 1.5) * 0.25})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(h.x, h.y, r * 0.8, 0, Math.PI * 2);
  ctx.stroke();
  // Sparks gets a second outer ring that pulses on a slightly different beat
  // so the aura reads as actively buzzing.
  if (h.activePower.kind === "sparks-pigs") {
    const t2 = gameplayNow() / 220;
    ctx.strokeStyle = `rgba(${color}, ${lowFlash.enabled ? 0.75 : 0.45 + Math.sin(t2) * 0.3})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(h.x, h.y, r * (lowFlash.enabled ? 1.12 : 1.05 + Math.sin(t2 * 1.2) * 0.1), 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawBuddyBlitzball(h: Hero): void {
  const t = gameplayNow() / 380;
  const pulseSlow = lowFlash.enabled ? 1 : 1 + Math.sin(t) * 0.16;
  const pulseFast = lowFlash.enabled ? 1 : 1 + Math.sin(t * 2.3) * 0.08;
  const baseR = 92 * pulseSlow;

  // Outer halo.
  const halo = ctx.createRadialGradient(h.x, h.y, baseR * 0.45, h.x, h.y, baseR * 1.5);
  halo.addColorStop(0, "rgba(190, 110, 255, 0.55)");
  halo.addColorStop(0.6, "rgba(140, 60, 220, 0.35)");
  halo.addColorStop(1, "rgba(140, 60, 220, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(h.x, h.y, baseR * 1.5, 0, Math.PI * 2);
  ctx.fill();

  if (lowFlash.enabled) {
    ctx.strokeStyle = "rgba(255, 240, 255, 0.95)";
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(h.x, h.y, baseR, 0, Math.PI * 2); ctx.stroke();
  }

  // Main orb.
  const orb = ctx.createRadialGradient(h.x - baseR * 0.3, h.y - baseR * 0.3, baseR * 0.05, h.x, h.y, baseR);
  orb.addColorStop(0, "rgba(225, 190, 255, 0.55)");
  orb.addColorStop(0.55, "rgba(170, 100, 240, 0.42)");
  orb.addColorStop(1, "rgba(110, 50, 190, 0.32)");
  ctx.fillStyle = orb;
  ctx.beginPath();
  ctx.arc(h.x, h.y, baseR, 0, Math.PI * 2);
  ctx.fill();

  // Surface band.
  ctx.strokeStyle = `rgba(230, 200, 255, ${lowFlash.enabled ? 0.75 : 0.55 + Math.sin(t * 1.5) * 0.3})`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(h.x, h.y, baseR * 0.92 * pulseFast, 0, Math.PI * 2);
  ctx.stroke();

  // Specular highlight.
  ctx.fillStyle = "rgba(255, 240, 255, 0.45)";
  ctx.beginPath();
  ctx.ellipse(h.x - baseR * 0.42, h.y - baseR * 0.42, baseR * 0.2, baseR * 0.1, -0.4, 0, Math.PI * 2);
  ctx.fill();
}

// --- Loop ----------------------------------------------------------------

let previousFrameAt: number | null = null;
let previousFrameWasActivePlay = false;
let lastCueGameplayNow = gameplayNow();
function frame(timestamp: number): void {
  syncCanvasCursor();
  const deltaMs = previousFrameAt === null ? 0 : Math.max(0, timestamp - previousFrameAt);
  previousFrameAt = timestamp;
  if (pauseController.countdown !== null) pauseController.advanceCountdown(deltaMs);
  else pauseController.advanceInactivity(deltaMs, state === "playing");
  update();
  const activePlay = state === "playing" && !pauseController.paused && pauseController.countdown === null;
  if (activePlay && previousFrameWasActivePlay) activeLevelPlayMs += deltaMs;
  previousFrameWasActivePlay = activePlay;
  render();
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
