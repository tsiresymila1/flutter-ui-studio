import 'package:go_router/go_router.dart';

import '../screens/details_screen.dart';
import '../screens/product_screen.dart';
import '../screens/profile_screen.dart';
import '../screens/settings_screen.dart';
import '../screens/showcase_screen.dart';

/// One route per screen; the first screen is the home route. Screens whose path extends another screen's are nested.
final GoRouter appRouter = GoRouter(
  initialLocation: '/',
  routes: <RouteBase>[
    GoRoute(path: '/', builder: (context, state) => const ShowcaseScreen()),
    GoRoute(
      path: '/settings',
      builder: (context, state) => const SettingsScreen(),
      routes: <RouteBase>[
        GoRoute(path: 'profile', builder: (context, state) => const ProfileScreen()),
      ],
    ),
    GoRoute(path: '/product/:id', builder: (context, state) => ProductScreen(id: state.pathParameters['id']!)),
    GoRoute(path: '/details', builder: (context, state) => const DetailsScreen()),
  ],
);
