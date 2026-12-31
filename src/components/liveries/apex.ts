// Vector masters for the three Apex textures, in the original artwork's
// coordinate system. No embedded bitmap is stretched behind the decals.
export type ApexFinish = "Carbon" | "White" | "Yellow";
export function apexSvg(finish: ApexFinish) {
  const carbon = finish === "Carbon",
    yellow = finish === "Yellow";
  const ground = carbon ? "#0c0d0f" : yellow ? "#ffd014" : "#ffffff";
  const grain = carbon ? "#1b1c1f" : yellow ? "#ffda38" : "#f5f5f6";
  const ink = carbon ? "#353639" : "#111216";
  const trim = yellow ? "#111216" : carbon ? "#f7ba39" : "#f5b400";
  const flash = yellow ? "#fff" : trim;
  function slashes(
    x: number,
    y: number,
    count: number,
    color: string,
    scale = 1,
  ) {
    return `<g fill="${color}" transform="translate(${x} ${y}) skewY(-12) scale(${scale})">${Array.from({ length: count }, (_, i) => `<path transform="translate(${i * 19} 0)" d="M0 0h11l-28 25h-11Z"/>`).join("")}</g>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="3600" height="4500" viewBox="0 0 1122 1402" preserveAspectRatio="none">
  <defs>
    <pattern id="weave" patternUnits="userSpaceOnUse" width="12" height="12" patternTransform="rotate(45)">
      <rect width="12" height="12" fill="${ground}"/>
      <path fill="${grain}" d="M0 0h5v6H0zM6 6h5v6H6z"/>
      <path stroke="${grain}" stroke-width=".9" d="M0 7H5M0 9H5M0 11H5M6 1H11M6 3H11M6 5H11"/>
    </pattern>
  </defs>
  <rect width="1122" height="1402" fill="url(#weave)"/>
  <g fill="${ink}">
    <path d="M0 151L280 92 461 69 261 115 244 133 0 184Z M450 75L597 43 638 1 603 51Z M617 156L1000 72 1030 71 1096 0H1064L1026 41Z"/>
    <path d="M0 380L169 345 110 370 100 390 0 413Z M755 252L1122 177V219L955 253 986 227 928 238 906 224Z"/>
    <path d="M0 584L123 558 147 537 320 499 276 524 161 552 143 575 0 606Z M322 507L455 485 514 448 432 515 383 523Z"/>
    <path d="M897 434L1122 385V413L1020 436 1044 414Z M0 704L290 644 138 691 127 711 0 738Z"/>
    <path d="M391 698L571 660 522 689 433 712 399 741 328 755Z M790 613L1122 539V575L900 622Z"/>
    <path d="M0 878L251 825 282 790 438 757 344 798 313 825 0 897Z M463 814L1122 672V705L797 772 785 758Z"/>
    <path d="M0 966L306 903 229 943 157 963 123 997 0 1024Z M350 965L744 880 674 910 634 944 555 963 566 948Z"/>
    <path d="M878 903L1122 852V884L996 912 967 905 925 914Z M0 1239L290 1177 160 1219 86 1274 0 1288Z"/>
    <path d="M484 1170L1095 1041 997 1085 835 1121 813 1142 659 1175 681 1149 609 1165 565 1204 452 1228Z M0 1380L360 1303 199 1354 152 1402H0Z M723 1315L1122 1230V1259L867 1309 841 1299Z"/>
  </g>
  <g stroke="${trim}" stroke-width="3.2" fill="none" stroke-linejoin="miter">
    <path d="M-5 130L376 43 426 -5M-5 272L586 147 645 183 1051 99M-5 340L325 270M-5 464L446 365M-5 477L447 377 551 275 1012 176 1128 50"/>
    <path d="M-5 671L341 596 458 484 1127 337M-5 700L336 625 460 518 1127 369M-5 814L336 742M-5 850L588 724 662 651 1127 549"/>
    <path d="M-5 965L645 824 1127 719M-5 1066L351 985 382 944 1127 787M-5 1220L497 1113 533 1075 1127 948M-5 1311L475 1208 508 1177 1127 1043M319 1410L458 1270 1127 1123M737 1408L804 1345 1127 1276"/>
  </g>
  <g fill="${trim}">
    <path d="M500 120L871 32 849 55Z M0 319L348 253 319 286 169 307 156 297Z M612 591L1031 503 1060 472 867 506 848 522Z"/>
    <path d="M114 804L392 728 369 751Z M452 1046L1061 905 1039 931Z M139 1227L359 1177 380 1154 221 1183 218 1193Z M768 1381L1122 1305V1330L961 1361 953 1351Z"/>
  </g>
  ${slashes(326, 111, 7, ink)}${slashes(897, 25, 3, flash, 0.85)}
  ${slashes(365, 263, 3, flash, 0.87)}${slashes(588, 286, 8, ink, 1.18)}
  ${slashes(982, 328, 7, ink)}${slashes(1071, 482, 3, flash, 0.83)}
  ${slashes(639, 621, 8, ink, 1.18)}${slashes(133, 773, 3, flash, 0.85)}
  ${slashes(186, 998, 8, ink)}${slashes(1081, 913, 3, flash, 0.85)}
  ${slashes(386, 1162, 3, flash, 0.85)}${slashes(466, 1235, 7, ink)}
  ${slashes(661, 1324, 8, ink)}${slashes(1048, 1295, 3, flash, 0.85)}
  </svg>`;
}
