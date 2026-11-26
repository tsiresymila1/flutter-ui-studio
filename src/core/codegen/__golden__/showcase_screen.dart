import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/theme/app_tokens.dart';
import '../../../shared/widgets/frame.dart';
import '../../../shared/widgets/info_panel.dart';
import '../../../shared/widgets/product_card.dart';
import '../application/showcase_actions.dart';

class ShowcaseScreen extends ConsumerWidget {
  const ShowcaseScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return DefaultTabController(
      length: 3,
      child: Scaffold(
        backgroundColor: AppColors.surface,
        appBar: AppBar(
          title: Text(
            'Showcase',
            style: TextStyle(
              fontSize: 20,
              fontWeight: FontWeight.w700,
              color: AppColors.primary,
            ),
          ),
          centerTitle: true,
          elevation: 2,
          bottom: TabBar(
            isScrollable: true,
            onTap: (index) => <VoidCallback?>[() => context.pushReplacement('/'), () => context.push('/settings/profile'), () => onHelpTab(ref)][index]?.call(),
            tabs: [
              Tab(text: 'Home', icon: Icon(Icons.home)),
              Tab(text: 'Profile'),
              Tab(text: 'Help'),
            ],
          ),
          actions: [
            IconButton(
              onPressed: () => onSearch(ref),
              icon: Icon(Icons.search, size: 28, color: AppColors.primary),
              tooltip: 'Search',
            ),
            IconButton(
              onPressed: () => context.push('/details'),
              icon: Icon(Icons.settings),
            ),
          ],
        ),
        drawer: Drawer(
          child: ListView(
            padding: EdgeInsets.zero,
            children: [
              DrawerHeader(
                child: Text(
                  'Menu',
                  style: AppTextStyles.title.copyWith(fontSize: 26),
                ),
              ),
              ListTile(
                leading: Icon(Icons.home),
                title: Text('Home'),
                onTap: () { Navigator.of(context).pop(); context.pushReplacement('/'); },
              ),
              ListTile(
                leading: Icon(Icons.settings),
                title: Text('Settings'),
                onTap: () { Navigator.of(context).pop(); onOpenSettings(ref); },
              ),
              ListTile(
                leading: Icon(Icons.person),
                title: Text('Profile'),
                onTap: () => Navigator.of(context).pop(),
              ),
            ],
          ),
        ),
        endDrawer: Drawer(
          child: ListView(
            padding: EdgeInsets.zero,
            children: [
              DrawerHeader(child: Text('Filters')),
              ListTile(
                leading: Icon(Icons.filter_list),
                title: Text('Newest first'),
                onTap: () { Navigator.of(context).pop(); onSort(ref); },
              ),
            ],
          ),
        ),
        body: SafeArea(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 12,
            children: [
              Container(
                constraints: BoxConstraints(maxWidth: 300),
                padding: EdgeInsets.all(16),
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                    colors: [AppColors.primary, Color(0xFFD0BCFF)],
                  ),
                  border: Border.all(color: Color(0xFF79747E), width: 1),
                  borderRadius: BorderRadius.only(
                    topLeft: Radius.circular(24),
                    topRight: Radius.circular(8),
                    bottomLeft: Radius.circular(8),
                    bottomRight: Radius.circular(24),
                  ),
                  boxShadow: [
                    BoxShadow(
                      color: Color(0x40000000),
                      offset: Offset(0, 4),
                      blurRadius: 8,
                      spreadRadius: 1,
                    ),
                  ],
                ),
                clipBehavior: Clip.hardEdge,
                child: Text(
                  'Styled',
                  style: TextStyle(
                    fontFamily: 'Roboto',
                    color: Color(0xFFFFFFFF),
                    decoration: TextDecoration.underline,
                    letterSpacing: 0.5,
                    wordSpacing: 2,
                  ),
                  softWrap: false,
                  semanticsLabel: 'Styled text',
                ),
              ),
              Container(
                width: 48,
                height: 48,
                decoration: BoxDecoration(
                  color: AppColors.primary,
                  shape: BoxShape.circle,
                ),
              ),
              OutlinedButton.icon(
                onPressed: () => context.push('/details'),
                style: OutlinedButton.styleFrom(
                  backgroundColor: AppColors.surface,
                  foregroundColor: AppColors.primary,
                  elevation: 0,
                  padding: EdgeInsets.symmetric(horizontal: 24, vertical: 12),
                  minimumSize: Size(double.infinity, 48),
                  textStyle: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w600,
                  ),
                  side: BorderSide(color: AppColors.primary, width: 2),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(8),
                  ),
                ),
                icon: Icon(
                  Icons.arrow_forward,
                  size: 20,
                  color: AppColors.primary,
                ),
                label: Text('Continue'),
              ),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  IconButton.filledTonal(
                    onPressed: () => onLike(ref),
                    icon: Icon(Icons.favorite),
                    tooltip: 'Like',
                  ),
                  Switch(
                    value: true,
                    onChanged: (value) => onAlertsChanged(ref, value),
                    activeTrackColor: AppColors.primary,
                  ),
                  Checkbox(
                    value: false,
                    onChanged: null,
                    activeColor: Theme.of(context).colorScheme.tertiary,
                  ),
                ],
              ),
              ClipRRect(
                borderRadius: BorderRadius.circular(12),
                child: Image.asset(
                  'assets/images/brand_logo.png',
                  width: 64,
                  height: 64,
                  fit: BoxFit.contain,
                  semanticLabel: 'Logo',
                ),
              ),
              Image.network(
                'https://example.com/banner.jpg',
                width: double.infinity,
                height: 120,
                fit: BoxFit.cover,
              ),
              Divider(
                height: 24,
                thickness: 2,
                indent: 16,
                endIndent: 16,
                color: Color(0xFFCAC4D0),
              ),
              TextField(
                decoration: InputDecoration(
                  labelText: 'Email',
                  hintText: 'you@example.com',
                  helperText: 'We never share it',
                  prefixIcon: Icon(Icons.mail, color: AppColors.primary),
                  border: OutlineInputBorder(),
                  filled: true,
                  fillColor: Color(0xFFF3EDF7),
                ),
                keyboardType: TextInputType.emailAddress,
                onChanged: (value) => onEmailChanged(ref, value),
                onSubmitted: (value) => onEmailSubmitted(ref, value),
              ),
              Card(
                elevation: 2,
                margin: EdgeInsets.all(8),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(16),
                ),
                clipBehavior: Clip.antiAlias,
                child: Opacity(
                  opacity: 0.8,
                  child: AspectRatio(
                    aspectRatio: 1.5,
                    child: Container(
                      decoration: BoxDecoration(color: Color(0xFFEADDFF)),
                    ),
                  ),
                ),
              ),
              Wrap(
                crossAxisAlignment: WrapCrossAlignment.center,
                spacing: 8,
                runSpacing: 4,
                children: [Text('One'), Text('Two')],
              ),
              SizedBox(
                height: 120,
                child: ListView(
                  padding: EdgeInsets.all(8),
                  children: [
                    Text('Item 1'),
                    SizedBox(height: 8),
                    Text('Item 2'),
                  ],
                ),
              ),
              Container(
                width: 80,
                height: 80,
                decoration: BoxDecoration(
                  gradient: RadialGradient(
                    center: Alignment.center,
                    radius: 0.7,
                    colors: [Color(0xFFFFFFFF), AppColors.primary],
                  ),
                ),
              ),
              Container(
                width: 80,
                height: 80,
                decoration: BoxDecoration(
                  gradient: SweepGradient(
                    center: Alignment.center,
                    colors: [Color(0xFFFF0000), Color(0xFF0000FF)],
                  ),
                ),
              ),
              Container(
                padding: EdgeInsets.all(8),
                decoration: BoxDecoration(
                  border: Border(
                    bottom: BorderSide(color: AppColors.primary, width: 2),
                    left: BorderSide(color: Color(0xFFB3261E), width: 4),
                  ),
                ),
                child: Text('Quote with side borders'),
              ),
              RadioGroup<String>(
                groupValue: 'Medium',
                onChanged: (value) => onSizeChanged(ref, value),
                child: Column(
                  children: [
                    RadioListTile<String>(
                      value: 'Small',
                      title: Text('Small'),
                      activeColor: AppColors.primary,
                    ),
                    RadioListTile<String>(
                      value: 'Medium',
                      title: Text('Medium'),
                      activeColor: AppColors.primary,
                    ),
                    RadioListTile<String>(
                      value: 'Large',
                      title: Text('Large'),
                      activeColor: AppColors.primary,
                    ),
                  ],
                ),
              ),
              ListTile(
                leading: Icon(Icons.person),
                title: Text('Profile'),
                subtitle: Text('Edit your account'),
                trailing: Icon(Icons.chevron_right),
                onTap: () => context.push('/settings/profile'),
              ),
              Slider(
                value: 30,
                onChanged: (value) => onVolume(ref, value, 'music', 0.5),
                max: 100,
                divisions: 10,
                activeColor: AppColors.primary,
              ),
              GestureDetector(
                onTap: () => onTerms(ref, 'terms', 2, true),
                child: Text(
                  'Terms of use',
                  style: TextStyle(decoration: TextDecoration.underline),
                ),
              ),
              SizedBox(
                height: 140,
                child: ListView.separated(
                  itemCount: _rows1.length,
                  itemBuilder: (context, index) => Row(
  mainAxisAlignment: MainAxisAlignment.spaceBetween,
  spacing: 8,
  children: [
    Text('${_rows1[index]['title']}'),
    Text(
      'Only ${_rows1[index]['price']}',
      style: TextStyle(fontWeight: FontWeight.w700),
    ),
  ],
),
                  separatorBuilder: (context, index) => SizedBox(height: 6),
                ),
              ),
              SizedBox(
                height: 120,
                child: GridView.builder(
                  gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                    crossAxisCount: 2,
                    mainAxisSpacing: 8,
                    crossAxisSpacing: 8,
                    childAspectRatio: 2,
                  ),
                  itemCount: _rows2.length,
                  itemBuilder: (context, index) => OutlinedButton(
  onPressed: () => context.push('/product/${Uri.encodeComponent(_rows2[index]['name']!)}'),
  child: Text('${_rows2[index]['name']}'),
),
                ),
              ),
              SizedBox(
                height: 160,
                child: GridView.count(
                  crossAxisCount: 3,
                  mainAxisSpacing: 8,
                  crossAxisSpacing: 4,
                  childAspectRatio: 1.2,
                  children: [Icon(Icons.star, semanticLabel: 'Star')],
                ),
              ),
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                padding: EdgeInsets.symmetric(horizontal: 8),
                child: Row(mainAxisSize: MainAxisSize.min, spacing: 8),
              ),
              Center(
                widthFactor: 0.5,
                child: Align(alignment: Alignment.bottomRight, heightFactor: 2),
              ),
              ProductCard(
                title: 'Headphones',
                price: '\$129',
                priceSize: 20,
                background: AppColors.surface,
                inset: EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                buyEnabled: false,
                width: double.infinity,
              ),
              InfoPanel(
                heading: 'News',
                footer: Text('Updated today'),
                actions: [
                  FilledButton(onPressed: () {}, child: Text('OK')),
                  TextButton(onPressed: () {}, child: Text('Cancel')),
                ],
                children: [
                  Text('First item'),
                  TextButton(onPressed: () => onRead(ref), child: Text('Read')),
                ],
              ),
              Frame(child: Text('Framed')),
              Frame(),
              ProductCard.danger(
                price: '\$0.00',
                onBuy2: () => context.push('/details'),
              ),
              ProductCard(),
            ],
          ),
        ),
        floatingActionButton: FloatingActionButton.extended(
          onPressed: () => onCreate(ref),
          backgroundColor: Theme.of(context).colorScheme.tertiaryContainer,
          foregroundColor: Theme.of(context).colorScheme.onTertiaryContainer,
          icon: Icon(Icons.add, size: 20),
          label: Text('New'),
        ),
        bottomNavigationBar: NavigationBar(
          selectedIndex: 0,
          onDestinationSelected: (index) => <VoidCallback?>[() => context.pushReplacement('/'), () => context.pushReplacement('/details'), () => onProfileTab(ref)][index]?.call(),
          destinations: [
            NavigationDestination(
              icon: Icon(Icons.home),
              selectedIcon: Icon(Icons.dashboard),
              label: 'Home',
            ),
            NavigationDestination(icon: Icon(Icons.search), label: 'Details'),
            NavigationDestination(
              icon: Icon(Icons.person, size: 28, color: Color(0xFFB3261E)),
              label: 'Profile',
            ),
          ],
        ),
      ),
    );
  }
}

const _rows1 = <Map<String, String>>[
  {'title': 'Headphones', 'price': '\$59'},
  {'title': 'Keyboard', 'price': '\$89'},
  {'title': 'It\'s a "quote" & \$5', 'price': '\$0'},
];

const _rows2 = <Map<String, String>>[
  {'name': 'One', 'photo': 'https://example.com/1.jpg'},
  {'name': 'Two', 'photo': 'https://example.com/2.jpg'},
  {'name': 'Three', 'photo': 'https://example.com/3.jpg'},
  {'name': 'Four', 'photo': 'https://example.com/4.jpg'},
];
