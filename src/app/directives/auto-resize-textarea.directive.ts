import {
  AfterViewInit,
  Directive,
  effect,
  ElementRef,
  HostListener,
  inject,
  input,
  OnDestroy,
} from '@angular/core';

@Directive({
  selector: 'textarea[appAutoResize]',
  standalone: true,
})
export class AutoResizeTextareaDirective implements AfterViewInit, OnDestroy {
  private readonly elementRef = inject<ElementRef<HTMLTextAreaElement>>(ElementRef);

  readonly autoResizeValue = input<string | null | undefined>(undefined);
  readonly minHeightPx = input<number>(76);

  private rafId: number | null = null;
  private initialized = false;

  constructor() {
    effect(() => {
      // Track value changes (including async hydration and programmatic updates)
      this.autoResizeValue();
      if (this.initialized) {
        this.scheduleResize();
      }
    });
  }

  ngAfterViewInit(): void {
    this.initialized = true;
    this.scheduleResize();
  }

  ngOnDestroy(): void {
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  @HostListener('input')
  onInput(): void {
    this.resizeNow();
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    this.scheduleResize();
  }

  private scheduleResize(): void {
    if (typeof requestAnimationFrame !== 'function') {
      this.resizeNow();
      return;
    }
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
    }
    this.rafId = requestAnimationFrame(() => {
      this.rafId = null;
      this.resizeNow();
    });
  }

  private resizeNow(): void {
    const textarea = this.elementRef.nativeElement;
    textarea.style.overflowY = 'hidden';
    textarea.style.resize = 'none';
    textarea.style.height = 'auto';

    const scrollHeight = textarea.scrollHeight;
    if (scrollHeight > 0) {
      const targetHeight = Math.max(scrollHeight, this.minHeightPx());
      textarea.style.height = `${targetHeight}px`;
    }
  }
}

