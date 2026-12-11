"use client";

import { useRef, useState, useEffect, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface RecommendationCarouselProps {
  title: string;
  subtitle?: string;
  children: ReactNode[];
  className?: string;
}

/**
 * Horizontal scrollable carousel with drag support (mouse + touch).
 * Navigation buttons appear on hover and hide on mobile/touch devices.
 * Optimized for RTL layouts.
 */
export function RecommendationCarousel({
  title,
  subtitle,
  children,
  className,
}: RecommendationCarouselProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [startX, setStartX] = useState(0);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [showNav, setShowNav] = useState(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  // Check scroll boundaries
  const updateScrollButtons = () => {
    if (!containerRef.current) return;
    const { scrollLeft, scrollWidth, clientWidth } = containerRef.current;
    const isRtl = document.documentElement.dir === "rtl";
    
    if (isRtl) {
      setCanScrollLeft(scrollLeft > -(scrollWidth - clientWidth));
      setCanScrollRight(scrollLeft < 0);
    } else {
      setCanScrollLeft(scrollLeft > 0);
      setCanScrollRight(scrollLeft < scrollWidth - clientWidth - 1);
    }
  };

  useEffect(() => {
    updateScrollButtons();
    const container = containerRef.current;
    if (container) {
      container.addEventListener("scroll", updateScrollButtons);
      return () => container.removeEventListener("scroll", updateScrollButtons);
    }
  }, [children]);

  // Mouse drag handlers
  const handleMouseDown = (e: React.MouseEvent) => {
    setIsDragging(true);
    setStartX(e.pageX - (containerRef.current?.offsetLeft ?? 0));
    setScrollLeft(containerRef.current?.scrollLeft ?? 0);
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging) return;
    e.preventDefault();
    const x = e.pageX - (containerRef.current?.offsetLeft ?? 0);
    const walk = (x - startX) * 2;
    if (containerRef.current) {
      containerRef.current.scrollLeft = scrollLeft - walk;
    }
  };

  // Touch handlers (native scroll works, but we track for UI feedback)
  const handleTouchStart = () => {
    setIsDragging(true);
  };

  const handleTouchEnd = () => {
    setIsDragging(false);
  };

  // Navigation
  const scroll = (direction: "left" | "right") => {
    if (!containerRef.current) return;
    const scrollAmount = containerRef.current.clientWidth * 0.8;
    const isRtl = document.documentElement.dir === "rtl";
    
    containerRef.current.scrollBy({
      left: direction === "left" 
        ? (isRtl ? scrollAmount : -scrollAmount)
        : (isRtl ? -scrollAmount : scrollAmount),
      behavior: "smooth",
    });
  };

  return (
    <section
      className={cn("space-y-4", className)}
      onMouseEnter={() => setShowNav(true)}
      onMouseLeave={() => setShowNav(false)}
    >
      <div className="flex items-baseline justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">
            {title}
          </h2>
          {subtitle && (
            <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
          )}
        </div>
        {/* Desktop navigation buttons */}
        <div
          className={cn(
            "hidden gap-2 transition-opacity sm:flex",
            showNav ? "opacity-100" : "opacity-0 pointer-events-none",
          )}
        >
          <Button
            variant="outline"
            size="icon"
            className="h-9 w-9"
            onClick={() => scroll("left")}
            disabled={!canScrollLeft}
            aria-label="Previous"
          >
            <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="h-9 w-9"
            onClick={() => scroll("right")}
            disabled={!canScrollRight}
            aria-label="Next"
          >
            <ChevronRight className="h-4 w-4 rtl:rotate-180" />
          </Button>
        </div>
      </div>

      <div
        ref={containerRef}
        className={cn(
          "flex gap-4 overflow-x-auto scroll-smooth pb-4",
          "scrollbar-hide snap-x snap-mandatory",
          isDragging && "cursor-grabbing",
          !isDragging && "cursor-grab",
        )}
        onMouseDown={handleMouseDown}
        onMouseUp={handleMouseUp}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseUp}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {children.map((child, index) => (
          <div
            key={index}
            className="w-[280px] flex-shrink-0 snap-start sm:w-[320px]"
          >
            {child}
          </div>
        ))}
      </div>

      {/* Mobile scroll indicator */}
      <div className="flex justify-center gap-1 sm:hidden">
        <span className="h-1 w-8 rounded-full bg-primary/30" />
        <span className="h-1 w-2 rounded-full bg-primary/10" />
      </div>
    </section>
  );
}