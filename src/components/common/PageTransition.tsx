import { type ReactNode, useEffect } from 'react';
import { useLocation, type Location } from 'react-router-dom';
import { PAGE_TRANSITION_LAYER_CONTEXT_VALUES, PageTransitionLayerContext } from './PageTransitionLayer';
import './PageTransition.scss';

type TransitionVariant = 'vertical' | 'ios';

interface PageTransitionProps {
  render: (location: Location) => ReactNode;
  getRouteOrder?: (pathname: string) => number | null;
  getTransitionVariant?: (fromPathname: string, toPathname: string) => TransitionVariant;
  scrollContainerRef?: React.RefObject<HTMLElement | null>;
}

/**
 * Instant route switch without slide/crossfade animation lag.
 * Resets the scroll container to the top when navigating to a different pathname.
 */
export function PageTransition({ render, scrollContainerRef }: PageTransitionProps) {
  const location = useLocation();

  useEffect(() => {
    const container = scrollContainerRef?.current;
    if (container && typeof container.scrollTo === 'function') {
      container.scrollTo(0, 0);
    }
  }, [location.pathname, scrollContainerRef]);

  return (
    <div className="page-transition">
      <div className="page-transition__layer">
        <PageTransitionLayerContext.Provider value={PAGE_TRANSITION_LAYER_CONTEXT_VALUES.current}>
          {render(location)}
        </PageTransitionLayerContext.Provider>
      </div>
    </div>
  );
}
