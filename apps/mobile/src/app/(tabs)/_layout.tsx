import { BottomTabBar, Tabs } from 'expo-router/js-tabs'
import { MiniPlayer } from '@/components/LessonPlayer'
import { Icon, type IconName } from '@/components/ui'
import { font, useColors } from '@/lib/theme'

const TABS: { name: string; title: string; icon: IconName; on: IconName }[] = [
  { name: 'index', title: 'Home', icon: 'home-outline', on: 'home' },
  { name: 'courses', title: 'Courses', icon: 'book-outline', on: 'book' },
  { name: 'today', title: 'Today', icon: 'calendar-outline', on: 'calendar' },
  { name: 'weak', title: 'Weak', icon: 'locate-outline', on: 'locate' },
  { name: 'cards', title: 'Cards', icon: 'albums-outline', on: 'albums' },
]

export default function TabLayout() {
  const c = useColors()
  return (
    <Tabs
      tabBar={(props) => (
        <>
          <MiniPlayer />
          <BottomTabBar {...props} />
        </>
      )}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: c.page },
        tabBarActiveTintColor: c.accent,
        tabBarInactiveTintColor: c.muted,
        tabBarLabelStyle: { fontFamily: font.medium, fontSize: 11 },
        tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.line },
      }}
    >
      {TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: tab.title,
            tabBarIcon: ({ focused, color }) => (
              <Icon name={focused ? tab.on : tab.icon} size={23} color={color as string} />
            ),
          }}
        />
      ))}
    </Tabs>
  )
}
