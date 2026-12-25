import { T, useGT } from "gt-react";
import { Check, ChevronLeft, ChevronRight, ChevronsUpDown } from "lucide-react";
import { useState } from "react";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxSearchInput,
  ComboboxTrigger,
} from "~/components/ui/combobox";
import {
  filterSpecKitFeatures,
  parseSpecKitFeatureName,
  type SpecKitFeatureFolder,
} from "./specKitPipeline.logic";

export function SpecFeatureSelector({
  features,
  activeFeature,
  onSelect,
}: {
  readonly features: ReadonlyArray<SpecKitFeatureFolder>;
  readonly activeFeature: SpecKitFeatureFolder | null;
  readonly onSelect: (featurePath: string) => void;
}) {
  const gt = useGT();
  const [query, setQuery] = useState("");
  const filteredFeatures = filterSpecKitFeatures(features, query);
  const activeIndex = activeFeature
    ? features.findIndex((feature) => feature.path === activeFeature.path)
    : -1;
  const parsedActive = activeFeature ? parseSpecKitFeatureName(activeFeature.name) : null;
  const hasNewer = activeIndex > 0;
  const hasOlder = activeIndex >= 0 && activeIndex < features.length - 1;

  return (
    <div className="flex items-center gap-1.5">
      <div className="min-w-0 flex-1">
        <Combobox
          items={features}
          filteredItems={filteredFeatures}
          autoHighlight
          itemToStringLabel={(feature) => feature.name}
          isItemEqualToValue={(left, right) => left.path === right.path}
          value={activeFeature}
          onOpenChange={(open) => {
            if (!open) setQuery("");
          }}
          onValueChange={(feature) => {
            if (feature && feature.path !== activeFeature?.path) {
              onSelect(feature.path);
            }
          }}
        >
          <ComboboxTrigger
            render={<Button variant="outline" size="sm" />}
            aria-label={gt`Select active spec`}
            className="w-full justify-between"
          >
            <span className="flex min-w-0 flex-1 items-center gap-2 text-left">
              {parsedActive?.number ? (
                <Badge size="sm" variant="secondary">
                  <span className="font-mono tabular-nums">{parsedActive.number}</span>
                </Badge>
              ) : null}
              <span dir="ltr" className="truncate font-mono text-xs text-foreground">
                {parsedActive?.slug ?? ""}
              </span>
            </span>
            <ChevronsUpDown className="size-3.5 shrink-0 text-muted-foreground" />
          </ComboboxTrigger>
          <ComboboxPopup align="start" className="w-(--anchor-width) min-w-64 overflow-hidden">
            <ComboboxSearchInput
              dir="ltr"
              placeholder={gt`Search specs...`}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <ComboboxEmpty>
              <T>No matching specs.</T>
            </ComboboxEmpty>
            <ComboboxList scrollAreaClassName="max-h-64">
              {(feature: SpecKitFeatureFolder) => {
                const parsed = parseSpecKitFeatureName(feature.name);
                const isSelected = activeFeature?.path === feature.path;
                return (
                  <ComboboxItem key={feature.path} value={feature} hideIndicator>
                    {parsed.number ? (
                      <span className="w-8 shrink-0 font-mono text-2xs text-muted-foreground tabular-nums">
                        {parsed.number}
                      </span>
                    ) : null}
                    <span dir="ltr" className="min-w-0 flex-1 truncate font-mono text-xs">
                      {parsed.slug}
                    </span>
                    {isSelected ? (
                      <Check className="ml-auto size-3.5 shrink-0 text-foreground" />
                    ) : null}
                  </ComboboxItem>
                );
              }}
            </ComboboxList>
          </ComboboxPopup>
        </Combobox>
      </div>
      {features.length > 1 ? (
        <div className="flex shrink-0 items-center gap-0.5">
          <Button
            size="icon-xs"
            variant="ghost"
            disabled={!hasNewer}
            aria-label={gt`Newer spec`}
            onClick={() => {
              const target = features[activeIndex - 1];
              if (target) onSelect(target.path);
            }}
          >
            <ChevronLeft className="size-3.5" />
          </Button>
          <Button
            size="icon-xs"
            variant="ghost"
            disabled={!hasOlder}
            aria-label={gt`Older spec`}
            onClick={() => {
              const target = features[activeIndex + 1];
              if (target) onSelect(target.path);
            }}
          >
            <ChevronRight className="size-3.5" />
          </Button>
        </div>
      ) : null}
    </div>
  );
}
