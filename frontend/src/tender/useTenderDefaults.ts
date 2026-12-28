import { useEffect, useState } from "react";
import { getTenderDefaults } from "../api";

// The time allowed from market to award, from Admin settings.
export function useMarketToAwardMonths() {
  const [months, setMonths] = useState<number>();
  useEffect(() => {
    getTenderDefaults().then((d) => setMonths(d.marketToAwardMonths)).catch(() => undefined);
  }, []);
  return months;
}
