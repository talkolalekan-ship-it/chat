"use client";

import { STICKERS, type StickerId } from "@/lib/sticker-pack";
import styles from "./sticker-pack.module.css";

const ink = "#183d37";
const colors: Record<StickerId, [string, string]> = {
  happy: ["#ffdb74", "#f5a932"],
  love: ["#ffacc4", "#f06a91"],
  laugh: ["#f8df8d", "#fbb83c"],
  cool: ["#9fdfd4", "#51bda9"],
  wow: ["#d8bcff", "#b38ce9"],
  sad: ["#92cfff", "#64a7dd"],
  party: ["#ffba87", "#f58b58"],
  sleep: ["#c4ccff", "#9caaf3"],
};
const heart = "M0 4C-8-6-17 4 0 17 17 4 8-6 0 4Z";
const spark = "M0-8 2-2 8 0 2 2 0 8-2 2-8 0-2-2Z";

export function StickerArtwork({ id, size = 128 }: { id: StickerId; size?: number }) {
  const [light, shade] = colors[id];
  const label = STICKERS.find((s) => s.id === id)?.label;
  const normalEyes = <><circle cx="44" cy="56" r="4"/><circle cx="76" cy="56" r="4"/></>;
  const smile = <path d="M48 72Q60 90 72 72" fill="none" strokeWidth="4.5"/>;
  const closedEyes = <path d="M37 57Q44 49 51 57M69 57Q76 49 83 57" fill="none" strokeWidth="4"/>;
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={label + " sticker"} style={{ display: "block", maxWidth: "100%", flexShrink: 0 }}>
      <ellipse cx="59" cy="105" rx="34" ry="6" fill="#102924" opacity=".16"/>
      <g strokeLinejoin="round" strokeLinecap="round">
        <path d="M59 14C32 14 15 34 16 59 17 82 31 98 48 100l-4 10 18-9c24-1 42-14 43-39 1-27-18-48-46-48Z" fill={shade} stroke="#fff" strokeWidth="6"/>
        <path d="M59 17C32 17 18 36 19 57 20 76 35 88 56 87 79 87 99 74 101 55 101 31 82 17 59 17Z" fill={light}/>
        <path d="M29 45Q36 28 53 27" fill="none" stroke="#fff" strokeWidth="4" opacity=".65"/>
        <circle cx="35" cy="69" r="6" fill="#ff8f96" opacity=".67"/><circle cx="85" cy="69" r="6" fill="#ff8f96" opacity=".67"/>
        <g fill={ink} stroke={ink}>
          {id === "happy" && <>{closedEyes}{smile}</>}
          {id === "love" && <><path d={heart} transform="translate(44 50) scale(.75)" fill="#da356b" stroke="none"/><path d={heart} transform="translate(76 50) scale(.75)" fill="#da356b" stroke="none"/>{smile}</>}
          {id === "laugh" && <>{closedEyes}<path d="M43 67Q60 73 77 67 76 90 60 90 44 90 43 67Z" stroke="none"/><path d="M51 86Q60 77 69 86" fill="#ee7b91" stroke="none"/><path d="M48 70Q60 73 72 70L70 75H50Z" fill="#fff" stroke="none"/></>}
          {id === "cool" && <><path d="M35 51H56L58 55H62L64 51H85L81 65Q72 71 64 63L60 59 56 63Q48 71 39 65Z"/><path d="M39 55H48M68 55H77" stroke="#fff" strokeWidth="2" opacity=".75"/><path d="M49 75Q67 84 76 71" fill="none" strokeWidth="4"/></>}
          {id === "wow" && <><ellipse cx="44" cy="54" rx="6" ry="8"/><ellipse cx="76" cy="54" rx="6" ry="8"/><ellipse cx="60" cy="77" rx="9" ry="11"/><path d="M37 40L48 38M72 38L83 40" fill="none" strokeWidth="3"/></>}
          {id === "sad" && <>{normalEyes}<path d="M39 46L50 42M70 42L81 46M48 82Q60 68 72 82" fill="none" strokeWidth="4"/><path d="M78 59Q89 73 81 77 74 76 78 59Z" fill="#e5f8ff" stroke="#387aaa"/></>}
          {id === "party" && <>{closedEyes}<path d="M49 69Q60 80 71 69 70 83 60 86 50 83 49 69Z"/><path d="M71 74L91 66 95 75 72 78Z" fill="#f0d455" stroke="none"/></>}
          {id === "sleep" && <><path d="M36 58Q44 65 52 58M68 58Q76 65 84 58" fill="none" strokeWidth="4"/><ellipse cx="60" cy="75" rx="5" ry="7"/></>}
        </g>
        {id === "happy" && <g fill="#fff" stroke="#de9b2c" strokeWidth="1.5"><path d={spark} transform="translate(99 19)"/><path d={spark} transform="translate(19 27) scale(.6)"/></g>}
        {id === "love" && <g fill="#ff7f9d" stroke="#fff" strokeWidth="2"><path d={heart} transform="translate(96 17) scale(.75)"/><path d={heart} transform="translate(18 22) scale(.5)"/></g>}
        {id === "laugh" && <><path d="M22 61Q12 76 20 80 29 78 22 61ZM99 61Q109 76 101 80 92 78 99 61Z" fill="#69c9ff" stroke="#fff" strokeWidth="2"/></>}
        {id === "cool" && <path d={spark} transform="translate(100 26)" fill="#e8fff6" stroke="#fff" strokeWidth="2"/>}
        {id === "wow" && <g fill="#ffed87" stroke="#fff" strokeWidth="2"><path d={spark} transform="translate(101 18)"/><path d={spark} transform="translate(21 20) scale(.8)"/></g>}
        {id === "sad" && <path d="M23 28Q17 16 22 11 35 11 33 23" fill="none" stroke="#fff" strokeWidth="3" opacity=".9"/>}
        {id === "party" && <><path d="M35 29L45 7 63 26Z" fill="#8c6ee6" stroke="#fff" strokeWidth="3"/><path d="M41 16L52 23" stroke="#fff" strokeWidth="3"/><g strokeWidth="4" fill="none"><path d="M91 16L87 9M103 36L111 31" stroke="#a58beb"/><path d="M74 13L79 7M105 23L110 16M9 38L14 31" stroke="#55c5a8"/></g></>}
        {id === "sleep" && <path d="M85 18h10l-10 10h10M98 7h8l-8 8h8" fill="none" stroke="#616fbf" strokeWidth="3.5"/>}
      </g>
    </svg>
  );
}

export function StickerPicker({ onSelect }: { onSelect: (id: StickerId) => void }) {
  return (
    <section className={styles.picker} aria-label="Chat73 stickers">
      <div className={styles.heading}><strong>Stickers</strong><span>Chat73 originals</span></div>
      <div className={styles.grid}>
        {STICKERS.map(({ id, label }) => (
          <button key={id} type="button" className={styles.sticker} onClick={() => onSelect(id)} aria-label={"Send " + label + " sticker"}>
            <StickerArtwork id={id} size={62}/><span>{label}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
