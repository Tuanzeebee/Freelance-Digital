import 'package:flutter/material.dart';

import '../features/home/home_screen.dart';

class FreelanceDigitalApp extends StatelessWidget {
  const FreelanceDigitalApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Freelance Digital',
      theme: ThemeData(useMaterial3: true, colorSchemeSeed: Colors.indigo),
      home: const HomeScreen(),
    );
  }
}
