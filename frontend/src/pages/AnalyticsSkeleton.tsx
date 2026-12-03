import { SkeletonBox } from "../components/loading/LoadingPrimitives";
import "./Analytics.css";

export const AnalyticsSkeleton = () => (
  <div className="analytics__skeletonRoot" aria-busy="true" aria-label="กำลังโหลดข้อมูล Analytics">
    <div className="analytics__statsGrid analytics__statsGrid--six">
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className="analytics__statCard analytics__skeletonCard">
          <SkeletonBox width="52%" height="0.95rem" radius="0.35rem" />
          <SkeletonBox width="68%" height="2.15rem" radius="0.45rem" />
          <SkeletonBox width="44%" height="0.85rem" radius="0.35rem" />
        </div>
      ))}
    </div>

    <div className="analytics__trendPanel analytics__skeletonPanel">
      <div className="analytics__chartHeader">
        <SkeletonBox width="12rem" height="1.35rem" radius="0.4rem" />
        <SkeletonBox width="15rem" height="2.2rem" radius="999px" />
      </div>
      <div className="analytics__skeletonChart">
        <SkeletonBox width="100%" height="100%" radius="0.85rem" />
      </div>
    </div>

    <div className="analytics__detailPanel analytics__skeletonPanel">
      <SkeletonBox width="9rem" height="1.35rem" radius="0.4rem" />
      <div className="analytics__breakdownBody analytics__skeletonBreakdown">
        <div className="analytics__donut analytics__skeletonDonut">
          <SkeletonBox width="100%" height="100%" circle />
        </div>
        <div className="analytics__revenueList analytics__skeletonList">
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index} className="analytics__skeletonRow">
              <SkeletonBox width={`${48 - index * 5}%`} height="0.95rem" radius="0.35rem" />
              <SkeletonBox width="5.5rem" height="0.95rem" radius="0.35rem" />
            </div>
          ))}
        </div>
      </div>
    </div>
  </div>
);

export const AnalyticsPageSkeleton = () => (
  <main className="home analytics" aria-busy="true" aria-label="กำลังเปิดหน้า Analytics">
    <div className="analytics__skeletonHeader">
      <SkeletonBox width="8rem" height="2.1rem" radius="0.5rem" />
      <SkeletonBox width="10rem" height="0.95rem" radius="0.35rem" />
    </div>
    <div className="analytics__reportControls">
      <SkeletonBox width="22rem" height="2.75rem" radius="999px" />
      <SkeletonBox width="16rem" height="2.75rem" radius="0.65rem" />
    </div>
    <AnalyticsSkeleton />
  </main>
);
