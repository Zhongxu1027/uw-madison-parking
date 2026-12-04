import { ArrowUpRight, CarFront, Coins, Footprints, MapPin, type LucideIcon } from "lucide-react";
import { countEvent } from "./analytics";
import { copy, formatDriveTime, formatWalkEstimate, type Language } from "./language";
import type { Trip } from "./drive-times";
import { navigationUrl, type Coordinates, type rankGarages } from "./parking";
import { recommendParking, type ParkingRecommendation } from "./recommendations";
import type { madisonRateTime } from "./visitor-rates";

function RecommendationCard({ title, icon: Icon, pick, highlight, language, origin }: {
  origin?: Coordinates; title: string; icon: LucideIcon; pick?: ParkingRecommendation; highlight: "walk" | "spaces" | "rate"; language: Language;
}) {
  const t = copy[language];
  return (
    <article className="recommendation-card">
      <h3><Icon size={16} aria-hidden="true" />{title}</h3>
      {pick ? <>
        <strong>{pick.garage.name}</strong>
        <dl className="recommendation-metrics">
          {pick.driveMillis !== undefined && pick.arrivalAt !== undefined && <div>
            <dt>{t.driveTime}</dt><dd>{formatDriveTime(pick.driveMillis, pick.arrivalAt, language)}</dd>
          </div>}
          <div className={highlight === "walk" ? "winning-metric" : undefined}>
            <dt>{t.estimatedWalk}</dt><dd>{formatWalkEstimate(pick.distance, language)}</dd>
          </div>
          <div className={highlight === "spaces" ? "winning-metric" : undefined}>
            <dt>{t.spacesNow}</dt><dd>{pick.spaces.toLocaleString(language)}</dd>
          </div>
          <div className={highlight === "rate" ? "winning-metric" : undefined}>
            <dt>{pick.arrivalAt === undefined ? t.visitorRateNow : t.arrivalRate}</dt><dd>{pick.unitRate ? pick.price : t.checkPostedRate}</dd>
          </div>
        </dl>
        <a className="directions" href={navigationUrl(pick.garage, origin)} onClick={() => countEvent("route-drive")}
          aria-label={t.driveLabel(pick.garage.name)} target="_blank" rel="noreferrer">
          {t.drive}<ArrowUpRight size={14} aria-hidden="true" />
        </a>
      </> : <p>{t.noRecommendation}</p>}
    </article>
  );
}

export default function RecommendedParking({ rows, rateTime, buildingName, language, trip, origin }: {
  origin?: Coordinates; trip?: Trip; rows: ReturnType<typeof rankGarages>; rateTime: ReturnType<typeof madisonRateTime>; buildingName: string; language: Language;
}) {
  const t = copy[language];
  const { closest, mostSpaces, lowestRate } = recommendParking(rows, rateTime, language, trip);
  return (
    <section className="recommendations" aria-labelledby="recommendations-title">
      <h2 id="recommendations-title">{t.recommendedParking}</h2>
      <p className="recommendation-destination"><MapPin size={15} aria-hidden="true" />{t.walkDestination(buildingName)}</p>
      <div className="recommendation-grid">
        <RecommendationCard origin={origin} title={t.closest} icon={Footprints} pick={closest} highlight="walk" language={language} />
        <RecommendationCard origin={origin} title={t.mostSpaces} icon={CarFront} pick={mostSpaces} highlight="spaces" language={language} />
        <RecommendationCard origin={origin} title={trip ? t.lowestArrival : t.lowestRate} icon={Coins} pick={lowestRate} highlight="rate" language={language} />
      </div>
    </section>
  );
}
