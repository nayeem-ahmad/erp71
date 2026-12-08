import 'package:flutter/material.dart';

import '../ui/theme.dart';

class ShopApp extends StatelessWidget {
  const ShopApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'ERP71 Shop',
      debugShowCheckedModeBanner: false,
      theme: buildAppTheme(),
      themeMode: ThemeMode.light,
      home: Scaffold(appBar: AppBar(title: const Text('ERP71 Shop'))),
    );
  }
}
