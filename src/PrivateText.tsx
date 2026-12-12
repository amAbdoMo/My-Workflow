import { createContext, useContext, useState } from "react";
import type { KeyboardEvent, MouseEvent } from "react";

export const PrivacyMode = createContext(false);

type Props = { value: string; label?: string; href?: string };

export function PrivateText({ value, label = "client name", href }: Props) {
  const hidden = useContext(PrivacyMode);
  if (!hidden) return href ? <a href={href} target="_blank" rel="noreferrer" title={value}>{value}</a> : <bdi>{value}</bdi>;
  return <Reveal key={value} value={value} label={label} href={href} />;
}

export function PrivateAmount({ value }: { value: string }) {
  const hidden = useContext(PrivacyMode);
  return hidden
    ? <Reveal key={value} value={value} label="amount" amount />
    : <bdi className="money-value">{value}</bdi>;
}

function Reveal({ value, label, href, amount }: Props & { amount?: boolean }) {
  const [shown, setShown] = useState(false);
  const action = shown ? "Hide " + label : "Reveal " + label;
  const props = {
    className: amount ? "private-value money-value" : "private-value",
    title: shown && href ? value : action,
    "aria-label": shown ? undefined : action,
    onBlur: () => setShown(false),
    onKeyDown(event: KeyboardEvent<HTMLElement>) {
      if (event.key === "Escape" && shown) {
        event.stopPropagation();
        setShown(false);
      } else if (href && !shown && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        if (!event.repeat) setShown(true);
      }
    },
    onClick(event: MouseEvent<HTMLElement>) {
      if (href && shown) return;
      event.preventDefault();
      event.currentTarget.focus({ preventScroll: true });
      setShown(!shown);
    },
  };
  // Tabular digits give zeroes the same width without rendering the private price.
  const shape = !shown && amount ? value.replace(/\d/g, "0") : undefined;
  const text = (
    <bdi className={shown ? undefined : "private-blur"} aria-hidden={!shown} data-shape={shape}>
      {shape ? null : value}
    </bdi>
  );
  if (href) {
    return <a {...props} tabIndex={0} role={shown ? undefined : "button"} href={shown ? href : undefined}
      target="_blank" rel="noreferrer">{text}</a>;
  }
  return <button type="button" {...props} aria-pressed={shown}>{text}</button>;
}
