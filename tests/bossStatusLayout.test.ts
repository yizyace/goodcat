import { test } from "vitest";
import { runGame } from "./helpers/bossStatusGame";

test.each([1, 2])("boss flow at 390x844 with %i players", count => runGame(390, 844, count));
test.each([1, 2])("boss flow at 568x320 with %i players", count => runGame(568, 320, count));
