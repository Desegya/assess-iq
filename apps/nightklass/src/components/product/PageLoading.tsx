import { Skeleton, SkeletonCard } from '@/components/ui/Skeleton'

/** Shown the moment a student opens a page, so a slow connection never looks like a dead button. */
export function PageLoading() {
  return (
    <div role="status" aria-label="Loading page" className="mx-auto max-w-3xl space-y-5">
      <Skeleton className="h-8 w-2/3" />
      <Skeleton className="h-4 w-1/2" />
      <SkeletonCard />
      <SkeletonCard />
    </div>
  )
}
