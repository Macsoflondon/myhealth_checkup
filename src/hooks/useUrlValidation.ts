import { useState, useEffect } from "react";
import { getProviderWebsite } from "@/constants/providers";

interface UrlValidationResult {
  isValid: boolean | null; // null = still checking, true = valid, false = invalid
  isLoading: boolean;
  error: string | null;
}

/**
 * Hook to validate if a URL is likely valid.
 * Due to CORS restrictions, we can't always verify external URLs from the browser.
 * This hook performs basic validation and assumes URLs are valid unless obviously broken.
 */
export function useUrlValidation(url: string | undefined): UrlValidationResult {
  const [result, setResult] = useState<UrlValidationResult>({
    isValid: null,
    isLoading: true,
    error: null,
  });

  useEffect(() => {
    if (!url) {
      setResult({ isValid: false, isLoading: false, error: "No URL provided" });
      return;
    }

    // Basic URL format validation
    try {
      const parsedUrl = new URL(url);

      // Check for obviously invalid patterns
      if (!parsedUrl.protocol.startsWith("http")) {
        setResult({
          isValid: false,
          isLoading: false,
          error: "Invalid protocol",
        });
        return;
      }

      // Check for placeholder or obviously incomplete URLs
      if (
        url.includes("undefined") ||
        url.includes("null") ||
        url.endsWith("/products/") ||
        url.endsWith("/products")
      ) {
        setResult({
          isValid: false,
          isLoading: false,
          error: "Incomplete URL",
        });
        return;
      }

      // URL format is valid - assume it works (CORS prevents actual validation)
      setResult({ isValid: true, isLoading: false, error: null });
    } catch {
      setResult({
        isValid: false,
        isLoading: false,
        error: "Invalid URL format",
      });
    }
  }, [url]);

  return result;
}

/**
 * The provider's own website, for when a test's booking link cannot be
 * used, or null when we hold none. One record (`PROVIDER_WEBSITES`) serves
 * every provider: a second typed list here covered five of nine, sent the
 * other four to "#", and named a different domain for one.
 */
export function getProviderFallbackUrl(providerId: string): string | null {
  return getProviderWebsite(providerId) || null;
}
