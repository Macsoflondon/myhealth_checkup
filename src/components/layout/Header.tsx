import { ErrorBoundary } from "../common/ErrorBoundary";
import BrowseByCategoryBar from "./BrowseByCategoryBar";
import { DesktopCategoryToolbar } from "./DesktopCategoryToolbar";

interface HeaderProps {
  className?: string;
}

/**
 * Legacy header wrapper kept for pages that have not yet moved to MainLayout.
 * It renders the same brand bar and desktop category toolbar as MainLayout,
 * so every public page carries the toolbar.
 */
const Header = ({ className }: HeaderProps) => {
  return (
    <ErrorBoundary>
      <div className={className}>
        <BrowseByCategoryBar placement="straddle" />
        <DesktopCategoryToolbar />
      </div>
    </ErrorBoundary>
  );
};

export default Header;
