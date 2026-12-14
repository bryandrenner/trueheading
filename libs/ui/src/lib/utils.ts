// What components.json's `utils` alias names, as shadcn/ui's CLI writes it. Components
// from shadcn/ui's own registry, and so ours, import `cn` from its package instead. The
// CLI rewrites a component from another registry to import it from here.
export { cn } from 'cn'
