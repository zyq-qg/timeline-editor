import { h } from '../dom.ts';
import type {
  AlertOptions,
  ConfirmOptions,
  DialogApi,
  DialogOptions,
} from '../types.ts';

const isImeComposing = (ev: KeyboardEvent): boolean => ev.isComposing || ev.keyCode === 229;

const FOCUSABLE_SELECTOR =
  'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

const UPPER_OVERLAY_SELECTOR = '.overlay, .search-overlay, .menu, .help-overlay, .lightbox, .player-overlay';

let dialogSeq = 0;

interface StackEntry {
  overlay: HTMLElement;
  box: HTMLElement;
  dismiss: () => void;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => el.offsetParent !== null || getComputedStyle(el).position === 'fixed'
  );
}

function hasOverlayAbove(overlay: HTMLElement): boolean {
  const children = Array.from(document.body.children);
  const topIdx = children.indexOf(overlay);
  if (topIdx < 0) return false;
  for (let i = topIdx + 1; i < children.length; i++) {
    const child = children[i];
    if (child instanceof HTMLElement && child.id !== 'toast' && child.matches(UPPER_OVERLAY_SELECTOR)) {
      return true;
    }
  }
  return false;
}

/**
 * 通用弹窗管理器：支持嵌套栈、仅最顶层响应 Escape、遮罩点击关闭、
 * 模态 inert 背景隔离、Tab 焦点圈定、异步/同步 onAction 拦截关闭、关闭后恢复打开前焦点。
 */
export function createDialog(): DialogApi {
  const stack: StackEntry[] = [];

  function syncModalState(): void {
    const top = stack[stack.length - 1] ?? null;
    document.body.classList.toggle('has-modal', Boolean(top));
    const children = Array.from(document.body.children);

    if (!top) {
      for (const child of children) {
        if (child instanceof HTMLElement && child.dataset.dialogInert === '1') {
          child.inert = false;
          delete child.dataset.dialogInert;
        }
      }
      return;
    }

    const topIdx = children.indexOf(top.overlay);
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      if (!(child instanceof HTMLElement)) continue;
      const keepActive =
        child === top.overlay ||
        child.matches('.menu, .search-overlay') ||
        (topIdx >= 0 && i > topIdx && child.id !== 'toast');
      if (keepActive) {
        if (child.dataset.dialogInert === '1') {
          child.inert = false;
          delete child.dataset.dialogInert;
        }
      } else {
        child.inert = true;
        child.dataset.dialogInert = '1';
      }
    }
  }

  function onDocumentKeyDown(ev: KeyboardEvent): void {
    if (isImeComposing(ev)) return;
    if (ev.key !== 'Escape' && ev.key !== 'Tab') return;
    const top = stack[stack.length - 1];
    if (!top) return;
    if (document.querySelector('.menu') || document.querySelector('.search-overlay')) return;
    if (hasOverlayAbove(top.overlay)) return;

    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      top.dismiss();
      return;
    }

    const focusables = getFocusableElements(top.box);
    if (focusables.length === 0) {
      ev.preventDefault();
      top.box.setAttribute('tabindex', '-1');
      top.box.focus();
      return;
    }
    const first = focusables[0]!;
    const last = focusables[focusables.length - 1]!;
    const active = document.activeElement;
    const inside = active instanceof Node && top.box.contains(active);

    if (ev.shiftKey) {
      if (!inside || active === first) {
        ev.preventDefault();
        last.focus();
      }
    } else if (!inside || active === last) {
      ev.preventDefault();
      first.focus();
    }
  }

  function pushEntry(entry: StackEntry): void {
    if (stack.length === 0) {
      document.addEventListener('keydown', onDocumentKeyDown, true);
    }
    stack.push(entry);
  }

  function removeEntry(entry: StackEntry): void {
    const idx = stack.indexOf(entry);
    if (idx >= 0) {
      stack.splice(idx, 1);
    }
    if (stack.length === 0) {
      document.removeEventListener('keydown', onDocumentKeyDown, true);
    }
  }

  function open<T = string | boolean | null>(opts: DialogOptions<T>): Promise<T> {
    return new Promise<T>((resolve) => {
      const dismissValue = (
        opts.dismissValue === undefined ? null : opts.dismissValue
      ) as T;
      const previousFocus =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;

      let closed = false;
      let pendingAction = false;

      const titleId = `dialog-title-${++dialogSeq}`;

      const buttons = opts.actions.map((action) => {
        const cls = [
          'btn',
          action.primary ? 'btn-primary' : '',
          action.danger ? 'btn-danger' : '',
        ]
          .filter(Boolean)
          .join(' ');
        return h(
          'button',
          {
            class: cls,
            type: 'button',
            disabled: Boolean(action.disabled),
            onclick: () => {
              if (closed || pendingAction || action.disabled) return;
              if (opts.onAction) {
                const outcome = opts.onAction(action.value);
                if (outcome === false) return;
                if (outcome instanceof Promise) {
                  pendingAction = true;
                  outcome
                    .then((res) => {
                      pendingAction = false;
                      if (res !== false && !closed) {
                        close(action.value);
                      }
                    })
                    .catch((err) => {
                      pendingAction = false;
                      console.error(err);
                    });
                  return;
                }
              }
              close(action.value);
            },
          },
          action.label
        );
      });

      const boxClasses = ['dialog'];
      if (opts.wide) boxClasses.push('dialog-wide');
      if (opts.className) boxClasses.push(opts.className);

      const box = h(
        'div',
        {
          class: boxClasses.join(' '),
          role: 'dialog',
          'aria-modal': 'true',
          'aria-labelledby': titleId,
        },
        [
          h('h2', { id: titleId, class: 'dialog-title' }, opts.title || ''),
          h('div', { class: 'dialog-body' }, opts.content ?? null),
          h('div', { class: 'dialog-actions' }, buttons),
        ]
      );

      const overlay = h(
        'div',
        {
          class: 'overlay',
          onmousedown: (ev: MouseEvent) => {
            if (ev.target === overlay) {
              close(dismissValue);
            }
          },
        },
        box
      );

      const entry: StackEntry = {
        overlay,
        box,
        dismiss: () => close(dismissValue),
      };

      function close(value: T): void {
        if (closed) return;
        closed = true;
        removeEntry(entry);
        if (overlay.parentNode) {
          overlay.parentNode.removeChild(overlay);
        }
        syncModalState();
        if (previousFocus && typeof previousFocus.focus === 'function') {
          try {
            previousFocus.focus();
          } catch {
            // 之前的焦点元素可能已被重绘移除
          }
        }
        resolve(value);
      }

      pushEntry(entry);
      document.body.appendChild(overlay);
      syncModalState();

      if (opts.onOpen) {
        opts.onOpen(box, close);
      }

      const focusTarget =
        box.querySelector<HTMLElement>('[data-autofocus]') ??
        box.querySelector<HTMLElement>('.btn-primary:not(:disabled)') ??
        buttons.find((btn) => !btn.disabled) ??
        null;
      focusTarget?.focus();
    });
  }

  function confirm(opts: ConfirmOptions): Promise<boolean> {
    return open<boolean>({
      title: opts.title ?? '请确认',
      content: h('p', { class: 'dialog-text' }, opts.message),
      actions: [
        { label: opts.cancelLabel ?? '取消', value: false },
        {
          label: opts.okLabel ?? '确定',
          value: true,
          primary: !opts.danger,
          danger: Boolean(opts.danger),
        },
      ],
      dismissValue: false,
    });
  }

  async function alert(opts: AlertOptions): Promise<void> {
    await open<boolean>({
      title: opts.title ?? '提示',
      content: h('p', { class: 'dialog-text' }, opts.message),
      actions: [{ label: opts.okLabel ?? '知道了', value: true, primary: true }],
      dismissValue: true,
    });
  }

  function closeAll(): void {
    while (stack.length > 0) {
      const top = stack[stack.length - 1];
      if (!top) break;
      top.dismiss();
    }
  }

  return {
    open,
    confirm,
    alert,
    get openCount(): number {
      return stack.length;
    },
    closeAll,
  };
}
