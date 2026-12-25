// One pen drawing per file, coloured by the variables in art.css. The duck is in every one.
import book from "./book.svg";
import branch from "./branch.svg";
import browser from "./browser.svg";
import bug from "./bug.svg";
import bulb from "./bulb.svg";
import buoy from "./buoy.svg";
import cards from "./cards.svg";
import chest from "./chest.svg";
import clock from "./clock.svg";
import cloud from "./cloud.svg";
import compass from "./compass.svg";
import container from "./container.svg";
import crates from "./crates.svg";
import database from "./database.svg";
import desk from "./desk.svg";
import document from "./document.svg";
import funnel from "./funnel.svg";
import gate from "./gate.svg";
import gauge from "./gauge.svg";
import hook from "./hook.svg";
import hourglass from "./hourglass.svg";
import key from "./key.svg";
import ladder from "./ladder.svg";
import layers from "./layers.svg";
import lens from "./lens.svg";
import letter from "./letter.svg";
import lock from "./lock.svg";
import locks from "./locks.svg";
import loupe from "./loupe.svg";
import map from "./map.svg";
import network from "./network.svg";
import pipeline from "./pipeline.svg";
import plug from "./plug.svg";
import puzzle from "./puzzle.svg";
import queue from "./queue.svg";
import redact from "./redact.svg";
import robotarm from "./robotarm.svg";
import rope from "./rope.svg";
import scales from "./scales.svg";
import shield from "./shield.svg";
import signpost from "./signpost.svg";
import spanner from "./spanner.svg";
import stages from "./stages.svg";
import telescope from "./telescope.svg";
import terminal from "./terminal.svg";
import testtube from "./testtube.svg";
import toggle from "./toggle.svg";

export const ART = {
  book,
  branch,
  browser,
  bug,
  bulb,
  buoy,
  cards,
  chest,
  clock,
  cloud,
  compass,
  container,
  crates,
  database,
  desk,
  document,
  funnel,
  gate,
  gauge,
  hook,
  hourglass,
  key,
  ladder,
  layers,
  lens,
  letter,
  lock,
  locks,
  loupe,
  map,
  network,
  pipeline,
  plug,
  puzzle,
  queue,
  redact,
  robotarm,
  rope,
  scales,
  shield,
  signpost,
  spanner,
  stages,
  telescope,
  terminal,
  testtube,
  toggle,
};

export type ArtName = keyof typeof ART;
