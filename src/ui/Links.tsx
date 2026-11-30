// The three things a reviewer looks for: the pitch deck, the demo video and the code.
// Set VITE_DECK_URL / VITE_YOUTUBE_URL to override; the YouTube button hides until a link is set.
import { FaGithub, FaYoutube } from "react-icons/fa6";
import { MdSlideshow } from "react-icons/md";

export const LINKS = {
  deck: (import.meta.env.VITE_DECK_URL as string | undefined) || "https://claude.ai/artifact/KoSXeZ3bzdwds776uthJBJ",
  video: (import.meta.env.VITE_YOUTUBE_URL as string | undefined) || "https://youtu.be/8HPHvLmWM30",
  code: "https://github.com/madaanmayank/rail-saathi",
};

export function LinkButtons({ big }: { big?: boolean }) {
  const items = [
    { href: LINKS.deck, label: "Pitch deck", icon: <MdSlideshow />, cls: "deck" },
    { href: LINKS.video, label: "Demo video", icon: <FaYoutube />, cls: "yt" },
    { href: LINKS.code, label: "GitHub", icon: <FaGithub />, cls: "gh" },
  ].filter((x) => x.href);
  return (
    <div className={`linkbtns ${big ? "big" : ""}`}>
      {items.map((x) => (
        <a key={x.cls} className={`lb ${x.cls}`} href={x.href} target="_blank" rel="noreferrer">
          <span className="lb-ic" aria-hidden>{x.icon}</span>{x.label}
        </a>
      ))}
    </div>
  );
}
