import 'package:go_router/go_router.dart';

import '../screens/details_screen.dart';
import '../screens/profile_screen.dart';
import '../screens/showcase_screen.dart';

/// One route per screen; the first screen is the home route.
final GoRouter appRouter = GoRouter(
  initialLocation: '/',
  routes: <RouteBase>[
    GoRoute(path: '/', builder: (context, state) => const ShowcaseScreen()),
    GoRoute(path: '/settings/profile', builder: (context, state) => const ProfileScreen()),
    GoRoute(path: '/details', builder: (context, state) => const DetailsScreen()),
  ],
);
