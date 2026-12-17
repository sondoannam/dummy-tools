import {
  Activity,
  Archive,
  FolderTree,
  Gauge,
  LayoutGrid,
  type LucideIcon,
  Settings,
  Users,
} from "lucide-react";
import { motion, useAnimation, type Variants } from "motion/react";
import {
  type ForwardRefExoticComponent,
  forwardRef,
  type HTMLAttributes,
  type RefAttributes,
  useImperativeHandle,
} from "react";
import { ActivityIcon } from "./activity";
import { ArchiveIcon } from "./archive";
import { FolderTreeIcon } from "./folder-tree";
import { GaugeIcon } from "./gauge";
import { LayoutGridIcon } from "./layout-grid";
import { SettingsIcon } from "./settings";
import { UsersIcon } from "./users";

export interface IconHandle {
  startAnimation: () => void;
  stopAnimation: () => void;
}

type Animated = ForwardRefExoticComponent<
  HTMLAttributes<HTMLDivElement> & {
    size?: number;
    strokeWidth?: number;
  } & RefAttributes<IconHandle>
>;

/** Sidebar icons that have a drawn animation of their own (lucide-animated). */
const ANIMATED = new Map<LucideIcon, Animated>([
  [Gauge, GaugeIcon],
  [Users, UsersIcon],
  [LayoutGrid, LayoutGridIcon],
  [Activity, ActivityIcon],
  [FolderTree, FolderTreeIcon],
  [Archive, ArchiveIcon],
  [Settings, SettingsIcon],
]);

/** Every other icon gets the same short wiggle. */
const WIGGLE: Variants = {
  normal: { rotate: 0, scale: 1 },
  animate: {
    rotate: [0, -12, 9, -5, 0],
    scale: [1, 1.08, 1],
    transition: { duration: 0.5, ease: "easeInOut" },
  },
};

const Wiggle = forwardRef<IconHandle, { icon: LucideIcon; size: number; strokeWidth: number }>(
  ({ icon: Icon, size, strokeWidth }, ref) => {
    const controls = useAnimation();
    useImperativeHandle(ref, () => ({
      startAnimation: () => void controls.start("animate"),
      stopAnimation: () => void controls.start("normal"),
    }));
    return (
      <motion.span className="inline-flex" animate={controls} initial="normal" variants={WIGGLE}>
        <Icon size={size} strokeWidth={strokeWidth} aria-hidden />
      </motion.span>
    );
  },
);
Wiggle.displayName = "Wiggle";

/**
 * A sidebar icon that moves while its row is hovered or focused. The row holds
 * the ref and calls startAnimation and stopAnimation.
 */
export const NavIcon = forwardRef<
  IconHandle,
  { icon: LucideIcon; size: number; strokeWidth: number }
>(({ icon, size, strokeWidth }, ref) => {
  const Drawn = ANIMATED.get(icon);
  return Drawn ? (
    <Drawn ref={ref} size={size} strokeWidth={strokeWidth} className="inline-flex" aria-hidden />
  ) : (
    <Wiggle ref={ref} icon={icon} size={size} strokeWidth={strokeWidth} />
  );
});
NavIcon.displayName = "NavIcon";
