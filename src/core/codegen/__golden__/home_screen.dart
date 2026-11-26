import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';

class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 12,
          children: [
            Text(
              'Welcome',
              style: AppTextStyles.title.copyWith(color: AppColors.primary),
            ),
            Padding(
              padding: EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              child: FilledButton(onPressed: () {}, child: Text('Continue')),
            ),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Icon(Icons.home, size: 24),
                Container(
                  width: 120,
                  height: 48,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: Color(0xFFEADDFF),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Text('Card'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
