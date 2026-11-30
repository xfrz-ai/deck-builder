import { createFrameElements } from "@/lib/backgrounds/background-themes";
import type { SlideLayoutDefinition } from "@/lib/layouts/layout-definition";
import {
  createLayoutPhoto,
  createLayoutPill,
  createRotatedLayoutObject,
  WKND_COLORS,
} from "@/lib/layouts/layout-elements";
import { gridHeight, gridWidth, gridX, gridY } from "@/lib/layouts/layout-grid";
import { createLayoutText } from "@/lib/layouts/layout-text";
import { get3dObjectSrc } from "@/lib/themes/deck-themes";

const ID = "wknd-testimonial";
// One client quote on blue: a big quote mark, the quote over 17 columns and
// the person who said it in rows 10–11. Stars fill the right side.
const QUOTE_SIZE = 56;
const QUOTE_LINE_HEIGHT = 1.2;
const QUOTE_LINES = 5;
const AVATAR = gridHeight(2);
const PERSON_X = gridX(1) + AVATAR + 32;
// Konva drops a line that overflows its box by even a fraction.
const boxHeight = (lines: number, size: number, lineHeight: number) =>
  Math.ceil(lines * size * lineHeight) + 2;

export const WKND_TESTIMONIAL_LAYOUT: SlideLayoutDefinition = {
  id: ID,
  name: "Testimonial",
  category: "text",
  slide: {
    id: `layout-${ID}`,
    background: WKND_COLORS.blue,
    darkMode: true,
    elements: [
      {
        ...createRotatedLayoutObject({
          id: `${ID}-object`,
          file: "3d-stars.png",
          size: 560,
          center: { x: 1590, y: 470 },
          rotation: 8,
        }),
        src: get3dObjectSrc("stars", "yellow"),
      },
      ...createFrameElements(ID, "light"),
      ...createLayoutPill({
        id: `${ID}-pill`,
        text: "Client voice",
        x: gridX(1),
        y: gridY(1),
        width: 190,
        height: 50,
        fontSize: 24,
        color: WKND_COLORS.white,
      }),
      createLayoutText({
        id: `${ID}-mark`,
        text: "“",
        x: gridX(1) - 8,
        y: gridY(2),
        width: gridWidth(3),
        height: 160,
        fontSize: 220,
        fontWeight: 600,
        lineHeight: 1,
        color: WKND_COLORS.yellow,
      }),
      {
        ...createLayoutText({
          id: `${ID}-quote`,
          text: "They didn't just redesign our app. They sat at our counters for two weeks, and it shows in every screen our customers touch.",
          x: gridX(1),
          y: gridY(4),
          width: gridWidth(17),
          height: boxHeight(QUOTE_LINES, QUOTE_SIZE, QUOTE_LINE_HEIGHT),
          fontSize: QUOTE_SIZE,
          fontWeight: 500,
          lineHeight: QUOTE_LINE_HEIGHT,
          color: WKND_COLORS.white,
        }),
        letterSpacing: -QUOTE_SIZE * 0.02,
      },
      createLayoutPhoto({
        id: `${ID}-photo`,
        photo: 3,
        x: gridX(1),
        y: gridY(10),
        width: AVATAR,
        height: AVATAR,
        cornerRadius: AVATAR / 2,
      }),
      createLayoutText({
        id: `${ID}-name`,
        text: "Maya Putri",
        x: PERSON_X,
        y: gridY(10) + 18,
        width: gridWidth(12),
        height: boxHeight(1, 30, 1.2),
        fontSize: 30,
        fontWeight: 600,
        color: WKND_COLORS.white,
      }),
      createLayoutText({
        id: `${ID}-role`,
        text: "Head of Digital, Kopi Kita",
        x: PERSON_X,
        y: gridY(10) + 62,
        width: gridWidth(12),
        height: boxHeight(1, 22, 1.4),
        fontSize: 22,
        lineHeight: 1.4,
        color: WKND_COLORS.white,
        opacity: 0.8,
      }),
    ],
  },
};
