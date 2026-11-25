import 'package:flutter/material.dart';

class InfoPanel extends StatelessWidget {
  const InfoPanel({
    super.key,
    this.heading = 'Info',
    this.children = const [],
  });

  final String heading;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          spacing: 8,
          children: [
            Text(heading, style: TextStyle(fontWeight: FontWeight.w700)),
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              spacing: 4,
              children: [Text('Always shown'), ...children],
            ),
          ],
        ),
      ),
    );
  }
}
