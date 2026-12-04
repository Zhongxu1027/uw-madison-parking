import type { ReactNode } from "react";
import { ArrowUpRight, CarFront, Coins, Footprints, type LucideIcon } from "lucide-react";
import { countEvent } from "./analytics";
import { copy, formatDistance, type Language } from "./language";
import { navigationUrl, type Garage, type rankGarages } from "./parking";
import { recommendParking } from "./recommendations";
import type { madisonRateTime } from "./visitor-rates";

function RecommendationCard({ title, icon: Icon, garage, language, children }: {
  title: string; icon: LucideIcon; garage?: Garage; language: Language; children: ReactNode;
}) {
  const t = copy[language];
  return (
    <article className="recommendation-card">
      <h3><Icon size={16} aria-hidden="true" />{title}</h3>
      {garage ? <>
        <strong>{garage.name}</strong>
        <p>{children}</p>
        <a className="directions" href={navigationUrl(garage)} onClick={() => countEvent("route-drive")}
          aria-label={t.driveLabel(garage.name)} target="_blank" rel="noreferrer">
          {t.drive}<ArrowUpRight size={14} aria-hidden="true" />
        </a>
      </> : <p>{t.noRecommendation}</p>}
    </article>
  );
}

export default function RecommendedParking({ rows, rateTime, language }: {
  rows: ReturnType<typeof rankGarages>; rateTime: ReturnType<typeof madisonRateTime>; language: Language;
}) {
  const t = copy[language];
  const { closest, mostSpaces, lowestRate } = recommendParking(rows, rateTime, language);
  return (
    <section className="recommendations" aria-labelledby="recommendations-title">
      <h2 id="recommendations-title">{t.recommendedParking}</h2>
      <div className="recommendation-grid">
        <RecommendationCard title={t.closest} icon={Footprints} garage={closest?.garage} language={language}>
          {closest && <>{formatDistance(closest.distance, language)} · {t.openSpaces(closest.spaces)}</>}
        </RecommendationCard>
        <RecommendationCard title={t.mostSpaces} icon={CarFront} garage={mostSpaces?.garage} language={language}>
          {mostSpaces && t.spacesNow(t.openSpaces(mostSpaces.spaces))}
        </RecommendationCard>
        <RecommendationCard title={t.lowestRate} icon={Coins} garage={lowestRate?.garage} language={language}>
          {lowestRate?.price}
        </RecommendationCard>
      </div>
    </section>
  );
}
