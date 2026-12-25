'use client';

import { useEffect } from 'react';

const URL_PATTERN = /https?:\/\/[^\s<>"'`]+/gi;
const SKIP_SELECTOR = [
  'a',
  'area',
  'button',
  'input',
  'textarea',
  'select',
  'option',
  'script',
  'style',
  'code',
  'pre',
  'kbd',
  'samp',
  'svg',
  'noscript',
  'nextjs-portal',
  '[contenteditable]:not([contenteditable="false"])',
  '[role="button"]',
  '[role="link"]',
].join(',');

function trimUrlPunctuation(value: string): { url: string; trailing: string } {
  let end = value.length;

  while (end > 0) {
    const character = value[end - 1];

    if (/[.,!?;:]/.test(character)) {
      end -= 1;
      continue;
    }

    const pairs: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
    const opening = pairs[character];
    if (opening) {
      const closingCount = value.slice(0, end).split(character).length - 1;
      const openingCount = value.slice(0, end).split(opening).length - 1;
      if (closingCount > openingCount) {
        end -= 1;
        continue;
      }
    }

    break;
  }

  return { url: value.slice(0, end), trailing: value.slice(end) };
}

function isLinkableTextNode(node: Text): boolean {
  const parent = node.parentElement;
  return Boolean(parent && !parent.closest(SKIP_SELECTOR));
}

function linkifyTextNode(node: Text): void {
  if (!isLinkableTextNode(node)) return;

  const value = node.nodeValue ?? '';
  const matches = [...value.matchAll(URL_PATTERN)];
  if (matches.length === 0) return;

  const fragment = document.createDocumentFragment();
  let cursor = 0;

  for (const match of matches) {
    const raw = match[0];
    const start = match.index ?? 0;
    if (start < cursor) continue;

    fragment.append(document.createTextNode(value.slice(cursor, start)));

    const { url, trailing } = trimUrlPunctuation(raw);
    let validUrl: URL | null = null;

    try {
      const parsed = new URL(url);
      if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname) {
        validUrl = parsed;
      }
    } catch {
      validUrl = null;
    }

    if (!validUrl) {
      fragment.append(document.createTextNode(raw));
    } else {
      const anchor = document.createElement('a');
      anchor.className = 'bbk-auto-link';
      anchor.href = url;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.textContent = url;
      anchor.dataset.bbkAutoLink = 'true';
      fragment.append(anchor);
      if (trailing) fragment.append(document.createTextNode(trailing));
    }

    cursor = start + raw.length;
  }

  fragment.append(document.createTextNode(value.slice(cursor)));
  node.replaceWith(fragment);
}

function scanNode(root: Node): void {
  if (root.nodeType === Node.TEXT_NODE) {
    linkifyTextNode(root as Text);
    return;
  }

  if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) return;

  const element = root.nodeType === Node.ELEMENT_NODE ? root as Element : null;
  if (element?.matches(SKIP_SELECTOR) || element?.closest(SKIP_SELECTOR)) return;

  const walker = document.createTreeWalker(
    root,
    NodeFilter.SHOW_TEXT,
    {
      acceptNode(node) {
        return isLinkableTextNode(node as Text)
          ? NodeFilter.FILTER_ACCEPT
          : NodeFilter.FILTER_REJECT;
      },
    },
  );

  const textNodes: Text[] = [];
  while (walker.nextNode()) textNodes.push(walker.currentNode as Text);
  textNodes.forEach(linkifyTextNode);
}

/**
 * Portal-wide enhancement for plain HTTP(S) addresses in reader-facing text.
 * Watches later React updates too, so summaries, captions and dynamic sections
 * use the same rule without changing stored article content.
 */
export function PortalAutoLinker() {
  useEffect(() => {
    const root = document.body;
    if (!root) return;

    const observer = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === 'characterData') {
          scanNode(record.target);
        }

        for (const addedNode of record.addedNodes) {
          scanNode(addedNode);
        }
      }
    });

    observer.observe(root, { childList: true, characterData: true, subtree: true });
    scanNode(root);

    return () => observer.disconnect();
  }, []);

  return null;
}
