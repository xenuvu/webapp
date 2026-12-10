// Adapted from serafimcloud/21st, apps/web/components/ui/progress.tsx
// at b96d84dcf748d5e56f2f72f2bab9a4f7f33574cf. See LICENSE.
import * as React from "react";
import * as ProgressPrimitive from "@radix-ui/react-progress";

export const Progress = React.forwardRef<
  React.ComponentRef<typeof ProgressPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof ProgressPrimitive.Root>
>(({className, value = 0, max = 100, ...props}, ref) => (
  <ProgressPrimitive.Root ref={ref} value={value} max={max} className={className} {...props}>
    <ProgressPrimitive.Indicator
      style={{transform: `translateX(-${100 - 100 * (value ?? 0) / max}%)`}}
    />
  </ProgressPrimitive.Root>
));
Progress.displayName = ProgressPrimitive.Root.displayName;
