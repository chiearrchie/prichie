import {
  Briefcase,
  Car,
  Circle,
  Heart,
  Laptop,
  Plane,
  Shield,
  ShoppingBag,
  Sparkles,
  Utensils,
  Zap,
} from 'lucide-react';

export function CategoryIcon({
  name,
  className = 'h-4 w-4',
}: {
  name: string;
  className?: string;
}) {
  switch (name) {
    case 'utensils':
      return <Utensils className={className} />;
    case 'car':
      return <Car className={className} />;
    case 'zap':
      return <Zap className={className} />;
    case 'shopping-bag':
      return <ShoppingBag className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'heart':
      return <Heart className={className} />;
    case 'briefcase':
      return <Briefcase className={className} />;
    case 'laptop':
      return <Laptop className={className} />;
    case 'shield':
      return <Shield className={className} />;
    case 'plane':
      return <Plane className={className} />;
    default:
      return <Circle className={className} />;
  }
}
