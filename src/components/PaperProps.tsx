import { memo } from "react";
import type { TapeNumber } from "./tapeScene";

// All cuts are in a fixed 800 × 450 viewfinder. Keep the scraps inside
// the left quarter, the pennants in the top 16%, and the corners clear.
function Sign({ guest }: { guest: boolean }) {
  return (
    <g transform="translate(12 151) scale(.93) rotate(-8 85 35)">
      <path fill="#13090066" d="M3 10L181 5 177 81 7 88Z" />
      <path fill="#fff9d7" d="M0 3L177 0 173 78 4 82Z" />
      <path fill="#ffdb20" d="M2 6L174 3 171 73 7 77Z" />
      <path fill="#e93120" d="M4 6L173 3 172 13 6 16Z" />
      <path stroke="#21170e" strokeWidth="2" strokeDasharray="6 4" d="M11 65L164 62" />
      <text x="10" y="56" fill="#18140f" fontFamily="Arial Black, Arial, sans-serif"
        fontSize="40" fontWeight="1000" textLength="154" lengthAdjust="spacingAndGlyphs">HOSTAGE</text>
      <path fill="#7ae4e4" opacity=".84" d="M48 -11L133 -17 129 -12 133 -9 131 6 134 10 49 16 51 10 46 6 50 1Z" />
      <path stroke="white" strokeWidth="3" opacity=".45" d="M55 -5L125 -10M67 8L127 3" />
      {guest && <>
        <path fill="none" stroke="#de271b" strokeWidth="7" strokeLinecap="round"
          d="M10 51Q57 42 166 28M14 31L161 52" />
        <g transform="translate(19 60) rotate(5)">
          <path fill="#32190666" d="M4 3L152 0 148 56 7 58Z" />
          <path fill="#fffdf0" d="M0 2L148 -4 145 51 6 55Z" />
          {/* Kevin's felt tip. Hand-draw the capitals so the ink survives a font change. */}
          <path stroke="#182232" strokeWidth="5.3" strokeLinecap="round" strokeLinejoin="round" fill="none"
            d="M32 16C22 3 5 35 14 40Q22 45 30 27L21 29M30 27L29 41
               M43 11Q32 61 56 32L62 10M59 19L56 40
               M85 11L70 13 66 41 82 39M68 26L80 24
               M110 11C100 5 83 20 99 23S105 42 90 38
               M115 12L138 9M127 12L122 38" />
        </g>
      </>}
    </g>
  );
}

function Toast() {
  return (
    <g transform="translate(12 196) scale(.91) rotate(-5 90 65)">
      {/* A rim cut from a strip of coupon cyan, with a second wonky oval for the plate. */}
      <path fill="#190f0966" d="M6 86L25 70 87 62 148 68 181 85 169 106 121 119 61 116 18 105Z"/>
      <path fill="#75eeed" stroke="#fffde5" strokeWidth="5" d="M4 79L30 61 90 56 153 65 179 83 162 102 114 111 62 109 22 99Z"/>
      <path fill="#fffdf1" d="M21 80Q59 47 161 81Q159 97 85 99T21 80"/>
      <g stroke="#fff8dc" strokeWidth="4" strokeLinejoin="round">
        <path fill="#a94c17" d="M44 81L33 46 22 40 22 25 36 13 78 6 101 16 106 33 98 39 111 77Z"/>
        <path fill="#f3ae44" stroke="none" d="M50 73L39 39 29 34 34 22 72 14 94 20 95 31 88 36 99 67Z"/>
        <path fill="#a94c17" d="M65 79L79 41 72 34 78 18 98 10 146 20 161 35 159 50 148 55 137 91Z"/>
        <path fill="#ffbd51" stroke="none" d="M76 73L89 38 81 33 87 22 102 19 144 28 153 39 151 47 142 48 131 82Z"/>
      </g>
      <path fill="#e98225" d="M92 63L111 32 134 48 122 70Z"/>
      <path fill="#fff28b" d="M95 54L105 34 132 42 121 62Z"/>
      <path stroke="#fffbd9" strokeWidth="4" fill="none" d="M96 52L105 34 132 42"/>
      <path stroke="#a25118" strokeWidth="4" d="M50 36l4 -1M54 54l4 -2M122 73l6 1M44 90l6 -2M62 93l4 1M144 93l5 -3"/>
    </g>
  );
}

function Bunting() {
  return (
    <g>
      <path stroke="#442b19" strokeWidth="4" fill="none"
        d="M49 -4Q149 35 298 -4M284 -4Q387 12 503 -3M492 -3Q635 36 750 -6" />
      <path fill="#ffda21" d="M63 2L102 9 81 29Z M202 14L247 5 236 56Z M392 3L428 2 404 26Z M580 12L632 14 600 31Z M700 7L740 -1 723 35Z"/>
      <path fill="#f43b24" d="M106 11L151 13 123 32Z M251 4L293 -4 278 29Z M347 2L385 4 363 24Z M526 5L577 11 546 26Z M636 14L695 8 670 35Z"/>
      <path fill="#69e7ef" d="M155 14L198 14 185 56Z M302 -2L340 2 311 23Z M435 2L473 0 451 26Z M481 -3L521 4 494 23Z"/>
      <path stroke="#fffbe7" strokeWidth="5" d="M168 34L191 19M228 38L241 21M266 17L280 3M542 20L555 8M596 26L609 14M660 30L681 11"/>
    </g>
  );
}

export const PaperProps = memo(function PaperProps({ tape }: { tape: TapeNumber }) {
  return (
    <svg className="paper-props" viewBox="0 0 800 450" role="img"
      aria-label={tape === 1 ? "Hostage sign" : tape === 2 ? "A plate of buttered toast" :
        "Bunting. Kevin crossed out HOSTAGE and wrote GUEST."}>
      {tape === 3 && <Bunting />}
      {tape === 2 ? <Toast /> : <Sign guest={tape === 3} />}
    </svg>
  );
});
