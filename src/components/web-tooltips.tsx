import { useEffect } from 'react';
import { Platform } from 'react-native';

/**
 * Web only: a hover (and keyboard focus) tooltip for every icon-only control.
 *
 * Icon buttons already carry an accessibilityLabel (rendered as aria-label) for screen readers.
 * This shows that same label in a small tooltip, so there is one source of truth and every icon
 * in the site gets a message without changing each screen. Controls with visible text (longer
 * than an avatar's initials) don't get one: their text already says what they do.
 */

const ROLES = new Set(['button', 'link', 'checkbox', 'tab', 'switch', 'radio', 'img', 'menuitem']);
// Ionicons draw with private-use characters; they don't count as visible text.
const ICON_GLYPHS = /[-\s]/g;
const DELAY_MS = 250;

function labelFor(el: Element | null): { el: HTMLElement; label: string } | null {
  for (let node = el; node && node !== document.body; node = node.parentElement) {
    if (!(node instanceof HTMLElement)) continue;
    const label = node.getAttribute('aria-label')?.trim();
    const role = node.getAttribute('role') ?? (node.tagName === 'A' ? 'link' : node.tagName === 'BUTTON' ? 'button' : null);
    if (!label || !role || !ROLES.has(role)) continue;
    const visible = (node.innerText ?? '').replace(ICON_GLYPHS, '');
    return visible.length <= 2 ? { el: node, label } : null;
  }
  return null;
}

export function WebTooltips() {
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const tip = document.createElement('div');
    tip.setAttribute('role', 'tooltip');
    tip.id = 'paa-tooltip';
    tip.setAttribute('aria-hidden', 'true');  // nothing to announce until it has text
    Object.assign(tip.style, {
      position: 'fixed', zIndex: '2000', pointerEvents: 'none', opacity: '0', transition: 'opacity 120ms ease',
      background: '#15171c', color: '#fff', font: '500 12px/1.3 Inter, system-ui, sans-serif',
      padding: '6px 10px', borderRadius: '8px', maxWidth: '240px', whiteSpace: 'normal', textAlign: 'center',
      boxShadow: '0 6px 18px rgba(21,23,28,0.22)',
    } satisfies Partial<CSSStyleDeclaration>);
    document.body.appendChild(tip);

    let timer: ReturnType<typeof setTimeout> | undefined;
    let current: HTMLElement | null = null;

    const hide = () => {
      clearTimeout(timer);
      tip.style.opacity = '0';
      tip.setAttribute('aria-hidden', 'true');
      current?.removeAttribute('aria-describedby');
      current = null;
    };
    const show = (el: HTMLElement, label: string) => {
      current = el;
      tip.textContent = label;
      const r = el.getBoundingClientRect();
      const t = tip.getBoundingClientRect();
      const below = r.bottom + 8 + t.height < window.innerHeight;
      const left = Math.min(Math.max(8, r.left + r.width / 2 - t.width / 2), window.innerWidth - t.width - 8);
      tip.style.left = `${left}px`;
      tip.style.top = `${below ? r.bottom + 8 : r.top - t.height - 8}px`;
      tip.style.opacity = '1';
      tip.removeAttribute('aria-hidden');
    };
    const start = (target: EventTarget | null) => {
      const found = labelFor(target as Element | null);
      if (!found) { hide(); return; }
      if (found.el === current) return;
      hide();
      timer = setTimeout(() => show(found.el, found.label), DELAY_MS);
    };

    const onOver = (e: MouseEvent) => start(e.target);
    const onFocus = (e: FocusEvent) => {
      // Keyboard users get the tooltip too; a mouse click focuses without needing one.
      if ((e.target as HTMLElement).matches?.(':focus-visible')) start(e.target);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') hide(); };

    document.addEventListener('mouseover', onOver);
    document.addEventListener('focusin', onFocus);
    document.addEventListener('focusout', hide);
    document.addEventListener('mousedown', hide);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', hide, true);
    return () => {
      hide();
      document.removeEventListener('mouseover', onOver);
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('focusout', hide);
      document.removeEventListener('mousedown', hide);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', hide, true);
      tip.remove();
    };
  }, []);
  return null;
}
