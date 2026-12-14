"use client";

import {useEffect, useState} from "react";

export function useMobileEmbed() {
  const [embedded, setEmbedded] = useState(false);
  useEffect(() => {
    setEmbedded(new URLSearchParams(window.location.search).get("embed") === "mobile");
  }, []);
  return embedded;
}
