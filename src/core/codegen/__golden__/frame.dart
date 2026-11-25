import 'package:flutter/material.dart';

class Frame extends StatelessWidget {
  const Frame({
    super.key,
    this.child,
  });

  final Widget? child;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: EdgeInsets.all(8),
      decoration: BoxDecoration(
        border: Border.all(color: Color(0xFF79747E), width: 1),
        borderRadius: BorderRadius.circular(8),
      ),
      child: child ?? Text('Default content'),
    );
  }
}
