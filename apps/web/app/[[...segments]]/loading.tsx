import BottomNavigation from '../../components/BottomNavigation';
import LoadingSkeleton from '../../components/LoadingSkeleton';

export default function Loading() {
  return <div className="shell">
    <header className="top no-print" aria-hidden="true">
      <span className="skeleton sk-avatar"/>
      <div className="grow stack tight"><span className="skeleton sk-line sk-w-70"/><span className="skeleton sk-line sk-w-40"/></div>
      <span className="skeleton sk-avatar"/><span className="skeleton sk-avatar"/>
    </header>
    <main><LoadingSkeleton kind="page"/></main>
    <BottomNavigation/>
  </div>;
}
