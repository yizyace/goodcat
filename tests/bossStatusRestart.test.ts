import { test } from "vitest";
import { runGame } from "./helpers/bossStatusGame";

test.each([1, 2])("boss flow at 1280x800 with %i players", count => runGame(1280, 800, count));
