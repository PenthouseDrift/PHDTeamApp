import type { KitPanel as Panel } from "./art";
// Coordinates in the supplied 1200 x 848 reference. Scale from a measured
// part, never from the screen resolution. Each group has its own artboard.
export const groups: Record<Panel, [string, number, number, number, number]> = {
  left: ["Top trim", 76, 112, 447, 267],
  right: ["Grip panels", 87, 380, 428, 358],
  hood: ["Frames", 537, 112, 420, 290],
  roof: ["Lower trim", 508, 430, 479, 301],
  rear: ["Wheels & mount", 987, 225, 153, 393],
};
export const sheet = [76, 112, 1064, 626] as const;
export function dimensions(frame: number, three = false) {
  const size = (p: Panel) =>
    (three ? frames : groups)[p]
      .slice(3)
      .map((n) => (Number(n) * frame) / (three ? 141 : 227));
  return {
    left: size("left"),
    right: size("right"),
    hood: size("hood"),
    roof: size("roof"),
    rear: size("rear"),
  };
}
export function stencil(p: Panel) {
  const all = new Path2D();
  function part(s: string, mirror = 0) {
    const path = new Path2D(s);
    all.addPath(path);
    if (mirror) all.addPath(path, new DOMMatrix([-1, 0, 0, 1, mirror, 0]));
  }
  const circle = (x: number, y: number, r: number) =>
    `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
  function wheel(
    x: number,
    y: number,
    r: number,
    n: number,
    spoke: number,
    hub: number,
  ) {
    const a = new Path2D(circle(x, y, r));
    for (let i = 0; i < n; i++) {
      const angle = Math.PI / n - spoke;
      const dx = (r - 6) * Math.cos(angle),
        dy = (r - 6) * Math.sin(angle);
      const cut = new Path2D(
        `M${hub} 0L${dx} ${-dy}A${r - 6} ${r - 6} 0 0 1 ${dx} ${dy}Z`,
      );
      a.addPath(
        cut,
        new DOMMatrix().translate(x, y).rotate((i * 360) / n - 16),
      );
    }
    if (n === 8) a.addPath(new Path2D(circle(x, y, 8)));
    all.addPath(a);
  }
  if (p === "left") {
    part("M77 267V122Q77 113 87 113H295V119H88Q83 119 83 124V267Z", 599);
    part(
      "M167 160L203 142L212 161L229 154L220 136Q301 110 395 145L386 163L402 170L411 153L445 173L429 203Q310 129 181 191Z" +
        circle(279, 135, 7),
    );
    part(
      "M255 171H346L340 207H262Z" + circle(277, 186, 13) + circle(324, 186, 13),
    );
    part("M136 326Q117 311 122 275C131 196 238 202 241 278Q243 310 226 326Z");
    part(
      "M272 215Q297 236 325 215V327L313 342H284L272 327Z" + circle(299, 314, 6),
    );
    part("M344 229H377V323H344V296Q364 290 344 264Z");
    wheel(439, 269, 48, 8, 0.084, 14);
    part("M233 348H369L376 359L371 378H232L227 359Z");
  }
  if (p === "right") {
    part(
      "M137 393L180 380Q191 379 191 390V486H205V659H171L170 683H159L150 614Q146 593 128 593L88 606L92 546L112 540Q135 528 137 506L146 463L137 438Z M105 550a10 10 0 0 1 20 0v31a10 10 0 0 1 -20 0Z M131 554a11 11 0 0 1 22 0v29a11 11 0 0 1 -22 0Z" +
        circle(181, 631, 20) +
        circle(164, 657, 7) +
        circle(183, 388, 7) +
        circle(183, 497, 7) +
        circle(129, 535, 7),
      601,
    );
    part(
      "M216 389H249V614H216Z M255 385H276L270 397Q249 400 266 411Q263 453 294 478V617H255Z" +
        circle(264, 593, 6),
      603,
    );
    part(
      "M234 624H369L374 639L364 653H238L229 641Z M253 630H349V636H253Z M280 640H321V650H280Z M272 668H322L325 737H272Z M294 679H303V724H294Z",
    );
    part(
      circle(207, 692, 14) +
        "M230 691A15.5 15.5 0 1 1 258 700L251 723H240L236 705Q230 700 230 691Z M243 708H249V718H243Z",
      596,
    );
  }
  if (p === "hood") {
    part(
      "M538 113H764V372H538Z M591 238L629 195H671L707 238V317L681 357H622L591 317Z M576 378H730L735 393L729 400H576L571 393Z M586 382H622V397H586Z M641 387H664V397H641Z M695 388H719V397H695Z",
    );
    part(
      "M800 122L812 120L824 127H920L933 120L944 122L951 333L944 367H927L911 362H832L818 367H800L795 333Z M823 116H921L906 124H838Z M799 377H951L957 391L952 398H799L793 391Z",
    );
  }
  if (p === "roof") {
    part(
      "M509 434Q646 426 782 434V447L701 444L694 439H575L568 444L509 447Z M552 466L570 454H722L740 466V480L726 490V466L719 461H574L566 466V490L552 480Z" +
        circle(560, 474, 5) +
        circle(732, 474, 5),
    );
    part(
      "M538 500L543 494H588L591 507V726H543L538 721Z M559 535L566 541V601L559 605Z M559 617H568V693H559Z",
      1292,
    );
    part(
      "M783 493L799 483H954L970 493V507L955 518H892V490H860V518H798L783 507Z M799 494L804 486H854L858 492V515H803L799 509Z M895 492L900 486H949L954 494V509L950 515H895Z" +
        circle(790, 500, 5) +
        circle(963, 500, 5),
    );
    part(
      "M775 524H979V545H775Z M832 532H921V541H832Z M767 559H986V575H928V564H827V575H767Z" +
        circle(877, 584, 16),
    );
    part("M782 605H871V729H782Z M884 605H973V729H884Z");
  }
  if (p === "rear") {
    wheel(1089, 275, 49, 5, 0.095, 10);
    wheel(1088, 573, 44, 5, 0.1, 10);
    part(
      "M997 232H1013V304L1008 317L1019 364V490L1008 531L1013 548V612H997V548L1002 526L1012 484V365L999 319L1002 302V262H997Z M987 306H991L997 357L1005 360V481L995 487L991 537H987V475L998 470V375L987 369Z",
    );
    part(
      "M1024 354L1037 332H1049L1100 365Q1109 370 1109 382V464Q1109 474 1098 481L1047 512H1037L1024 490V460L1044 455V470L1051 473V372L1044 375V388L1024 381Z M1060 359Q1060 346 1070 352L1098 371Q1104 375 1104 383V463Q1104 471 1098 475L1070 491Q1060 495 1060 484Z" +
        circle(1042, 340, 5) +
        circle(1042, 504, 5),
    );
    part(
      "M1088 341L1130 370Q1139 375 1139 385V461Q1139 470 1130 476L1089 503V492L1126 467Q1133 464 1133 457V388Q1133 380 1126 377L1088 353Z",
    );
  }
  return all;
}

// Second NB4 sheet. The three printed borders share a single scale.
// Provisional paper-test width. Replace after physically checking the NB4.
export const nb4FrameMm = 88;
export const sections: Panel[] = ["left", "right", "hood"];
export const bounds = [50, 50, 850, 430] as const;
export const frames: typeof groups = {
  ...groups,
  left: ["1 · Strips", 50, 50, 227, 337],
  right: ["2 · Grips", 277, 50, 311, 430],
  hood: ["3 · Frames", 588, 50, 312, 372],
};
export function sectionPath(p: Panel) {
  const result = new Path2D();
  function draw(path: string) {
    result.addPath(new Path2D(path));
  }
  function copy(source: Panel, x: number, y: number, w: number, h: number) {
    const [, sx, sy, sw, sh] = groups[source];
    result.addPath(
      stencil(source),
      new DOMMatrix()
        .translate(x, y)
        .scale(w / sw, h / sh)
        .translate(-sx, -sy),
    );
  }
  if (p === "left") {
    draw(
      "M76 80L82 71H90L96 80V179L90 187H82L76 179Z M78 85L82 80H90L94 85V119H78Z M78 141H94V174L90 178H82L78 174Z M82 75a3 3 0 1 0 6 0a3 3 0 1 0 -6 0 M82 183a3 3 0 1 0 6 0a3 3 0 1 0 -6 0",
    );
    draw(
      "M104 65H113V98H104Z M101 103H113V194H101V182H106V114H101Z M123 60H133V63H126V158H133V161H123Z M123 164H133V198H123Z M128 129a10 10 0 1 0 20 0a10 10 0 1 0 -20 0",
    );
    for (const [a, b] of [
      [71, 84],
      [86, 91],
      [93, 99],
      [101, 125],
      [127, 133],
      [135, 159],
      [162, 168],
      [170, 175],
      [177, 190],
    ])
      result.rect(a === 127 ? 173 : 152, a, a === 127 ? 56 : 77, b - a);
    draw(
      "M74 206L81 207L77 253L82 246V257L77 261V335L81 377L73 378L71 255Z M86 245L93 233H102L109 244H94L91 249V334L94 339H109L102 350H94L86 337Z M94 238a4 4 0 1 0 8 0a4 4 0 1 0 -8 0 M94 345a4 4 0 1 0 8 0a4 4 0 1 0 -8 0",
    );
    for (const y of [224, 326]) {
      for (const dy of [0, 6, 22, 28])
        result.rect(
          dy === 0 || dy === 28 ? 115 : 111,
          y + dy,
          dy === 0 || dy === 28 ? 137 : 145,
          4,
        );
      result.rect(112, y + 11, 143, 10);
      for (const x of [131, 187]) result.roundRect(x, y + 13, 50, 6, 3);
    }
  }
  if (p === "right") {
    copy("left", 286, 55, 294, 176);
    draw("M416 162H451V164H416Z");
    copy("right", 293, 232, 283, 236);
    draw(
      "M344 249L352 245L359 249V258L352 263L344 258Z M510 249L518 245L525 249V258L518 263L510 258Z",
    );
  }
  if (p === "hood") {
    copy("hood", 614, 109, 263, 182);
    draw("M635 110H638V272H635Z M732 110H735V272H732Z");
    for (const [x, y, r] of [
      [643, 338, 33],
      [846, 342, 29],
    ]) {
      result.moveTo(x + r, y);
      result.arc(x, y, r, 0, 2 * Math.PI);
      result.closePath();
      for (let i = 0; i < 5; i++) {
        const a = (i * 2 * Math.PI) / 5 - Math.PI / 2;
        const point = (radius: number, t: number) =>
          [x + Math.cos(t) * radius, y + Math.sin(t) * radius] as const;
        result.moveTo(...point(7, a + 0.31));
        result.lineTo(...point(r - 3, a + 0.07));
        result.arc(x, y, r - 3, a + 0.07, a + (2 * Math.PI) / 5 - 0.07);
        result.lineTo(...point(7, a + (2 * Math.PI) / 5 - 0.31));
        result.closePath();
      }
    }
    draw(
      "M693 338L711 309Q714 305 720 305H773Q780 305 784 312L800 338H793L779 311L773 308H719L714 311L700 338Z M687 365L712 329L718 326H773L779 329L805 365V373L795 380H769L765 370H727L723 380H697L687 373Z M700 352L716 329H775L792 352L789 357H704Z M699 364H723V369H699Z M769 364H793V369H769Z M621 387H664V398H621Z M827 387H870V398H827Z M666 388L680 390L710 384H780L812 390L825 388V396L780 388H710L666 396Z M671 402H704V395H787V402H821V404H780V397H712V404H671Z",
    );
  }
  return result;
}
