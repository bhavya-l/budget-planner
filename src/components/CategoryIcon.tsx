import { Image } from 'react-native';

// Bundle once and reuse everywhere; categories never contain device-specific paths.
const images = {
  rent: require('../../assets/images/categories/rent.png'),
  utilities: require('../../assets/images/categories/utilities.png'),
  groceries: require('../../assets/images/categories/groceries.png'),
  dining: require('../../assets/images/categories/dining.png'),
  transport: require('../../assets/images/categories/transport.png'),
  education: require('../../assets/images/categories/education.png'),
  health: require('../../assets/images/categories/health.png'),
  fun: require('../../assets/images/categories/fun.png'),
  shopping: require('../../assets/images/categories/shopping.png'),
  childcare: require('../../assets/images/categories/childcare.png'),
  school: require('../../assets/images/categories/school.png'),
  other: require('../../assets/images/categories/other.png'),
};
type IconKey = keyof typeof images;
// Preserve legacy custom/archived category choices without a data migration.
const legacyIcons: Record<string, IconKey> = {
  '🏠': 'rent', '🏡': 'rent', '💡': 'utilities', '🛒': 'groceries',
  '🍔': 'dining', '🚗': 'transport', '📚': 'education', '💚': 'health',
  '🎉': 'fun', '🛍': 'shopping', '🧸': 'childcare', '🎒': 'school', '📦': 'other',
};

/** Decorative: the adjacent category name supplies the accessible label. */
export function CategoryIcon({ category, size = 32 }: {
  category?: { id?: string; emoji?: string };
  size?: number;
}) {
  const id = category?.id;
  const legacy = category?.emoji?.replace(/\uFE0F/g, '') ?? '';
  const key = id && Object.hasOwn(images, id) ? id as IconKey
    : Object.hasOwn(legacyIcons, legacy) ? legacyIcons[legacy] : 'other';
  return <Image source={images[key]} resizeMode="contain" accessible={false}
    accessibilityElementsHidden importantForAccessibility="no"
    style={{ width: size, height: size, flexShrink: 0 }} />;
}
