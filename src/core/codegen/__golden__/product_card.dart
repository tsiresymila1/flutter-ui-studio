import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme/app_tokens.dart';
import '../actions/shared_actions.dart';

class ProductCard extends ConsumerWidget {
  const ProductCard({
    super.key,
    this.title = 'Product',
    this.price = '\$9.99',
    this.priceSize = 16,
    this.background = const Color(0xFFFFFFFF),
    this.inset = const EdgeInsets.all(12),
    this.buyEnabled = true,
    this.maxLines = 2,
    this.width = 220,
    this.onBuy2,
  });

  const ProductCard.danger({
    super.key,
    this.title = 'Danger zone',
    this.price = '\$9.99',
    this.priceSize = 16,
    this.background = const Color(0xFFF9DEDC),
    this.inset = const EdgeInsets.all(12),
    this.buyEnabled = false,
    this.maxLines = 2,
    this.width = 220,
    this.onBuy2,
  });

  const ProductCard.compact({
    super.key,
    this.title = 'Product',
    this.price = '\$9.99',
    this.priceSize = 12,
    this.background = const Color(0xFFFFFFFF),
    this.inset = const EdgeInsets.all(4),
    this.buyEnabled = true,
    this.maxLines = 2,
    this.width = 160,
    this.onBuy2,
  });

  final String title;
  final String price;
  final double priceSize;
  final Color background;
  final EdgeInsets inset;
  final bool buyEnabled;
  final int maxLines;
  final double width;
  final VoidCallback? onBuy2;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Container(
      width: width,
      padding: inset,
      decoration: BoxDecoration(
        color: background,
        borderRadius: BorderRadius.circular(12),
        boxShadow: [
          BoxShadow(
            color: Color(0x33000000),
            offset: Offset(0, 2),
            blurRadius: 6,
            spreadRadius: 0,
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        spacing: 4,
        children: [
          Text(title, style: AppTextStyles.title, maxLines: maxLines),
          Text(
            price,
            style: TextStyle(fontSize: priceSize, color: AppColors.primary),
          ),
          FilledButton.icon(
            onPressed: buyEnabled ? onBuy2 ?? (() => onBuy(ref)) : null,
            icon: Icon(Icons.shopping_cart),
            label: Text('Buy'),
          ),
        ],
      ),
    );
  }
}
