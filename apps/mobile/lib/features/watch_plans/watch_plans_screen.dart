import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../core/analytics/analytics_service.dart';
import '../../core/models/watch_plan.dart';
import '../../core/config/app_config.dart';
import '../../core/layout/content_width.dart';
import '../../core/theme/app_tokens.dart';

class WatchPlansScreen extends StatefulWidget {
  const WatchPlansScreen({super.key});

  @override
  State<WatchPlansScreen> createState() => _WatchPlansScreenState();
}

class _WatchPlansScreenState extends State<WatchPlansScreen> {
  List<WatchPlan> _plans = [];
  bool _isLoading = true;

  @override
  void initState() {
    super.initState();
    _loadPlans();
  }

  List<WatchPlan> _getDefaultPlansForInstance() {
    if (AppConfig.instanceId == 'centum_academy') {
      return [
        WatchPlan(
          id: 'centum_plan_1',
          title: '100/100 Daily Mathematics Sprint',
          description: 'Master advanced calculus, linear algebra, geometry, and problem solving every day.',
          targetMinutesPerDay: 20,
          completedVideosCount: 8,
          streakDays: 5,
          createdAt: DateTime.now().subtract(const Duration(days: 5)),
        ),
        WatchPlan(
          id: 'centum_plan_2',
          title: 'STEM & Physics Intuition (30-Day Series)',
          description: 'Visualize physical phenomena, thermodynamics, quantum mechanics, and core concepts.',
          targetMinutesPerDay: 25,
          completedVideosCount: 4,
          streakDays: 3,
          createdAt: DateTime.now().subtract(const Duration(days: 3)),
        ),
        WatchPlan(
          id: 'centum_plan_3',
          title: 'Number Theory & Puzzles Mastery',
          description: 'Deep dive into primes, higher-dimensional geometry, entropy, and mathematical beauty.',
          targetMinutesPerDay: 15,
          completedVideosCount: 6,
          streakDays: 4,
          createdAt: DateTime.now().subtract(const Duration(days: 4)),
        ),
      ];
    } else {
      return [
        WatchPlan(
          id: 'ct_plan_1',
          title: 'Morning Prayer & Worship',
          description: 'Start your morning with inspiring praise, devotionals, and scripture meditation.',
          targetMinutesPerDay: 15,
          completedVideosCount: 12,
          streakDays: 7,
          createdAt: DateTime.now().subtract(const Duration(days: 7)),
        ),
        WatchPlan(
          id: 'ct_plan_2',
          title: 'Through the Gospels (30-Day Series)',
          description: 'Deep dive into the life, teachings, and spiritual lessons of Jesus Christ.',
          targetMinutesPerDay: 20,
          completedVideosCount: 5,
          streakDays: 3,
          createdAt: DateTime.now().subtract(const Duration(days: 3)),
        ),
      ];
    }
  }

  Future<void> _loadPlans() async {
    final prefs = await SharedPreferences.getInstance();
    final key = 'watch_plans_${AppConfig.instanceId}';
    final savedJson = prefs.getString(key);

    if (savedJson != null) {
      try {
        final List<dynamic> list = jsonDecode(savedJson);
        _plans = list.map((item) => WatchPlan.fromJson(item as Map<String, dynamic>)).toList();
      } catch (e) {
        _plans = _getDefaultPlansForInstance();
      }
    } else {
      _plans = _getDefaultPlansForInstance();
      await _savePlans();
    }

    if (mounted) {
      setState(() => _isLoading = false);
    }
  }

  Future<void> _savePlans() async {
    final prefs = await SharedPreferences.getInstance();
    final key = 'watch_plans_${AppConfig.instanceId}';
    final data = _plans.map((p) => p.toJson()).toList();
    await prefs.setString(key, jsonEncode(data));
  }

  Future<void> _showCreatePlanDialog() async {
    final messenger = ScaffoldMessenger.of(context);
    final newPlan = await showDialog<WatchPlan>(
      context: context,
      builder: (_) => const _CreateWatchPlanDialog(),
    );
    if (newPlan == null || !mounted) return;
    setState(() {
      _plans.insert(0, newPlan);
    });
    _savePlans();
    messenger.showSnackBar(
      SnackBar(content: Text('Created plan "${newPlan.title}"!')),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(
        automaticallyImplyLeading: false,
        title: Text(
          '${AppConfig.appName} Watch Plans',
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
        ),
        actions: [
          IconButton(
            icon: const Icon(Icons.add_circle_outline),
            tooltip: 'Create Plan',
            onPressed: _showCreatePlanDialog,
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _showCreatePlanDialog,
        icon: const Icon(Icons.add),
        label: const Text('New Plan'),
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : _plans.isEmpty
              ? Center(
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(Icons.school_outlined, size: 64, color: context.tokens.onSurfaceDisabled),
                      const SizedBox(height: 12),
                      const Text('No watch plans created yet.'),
                      const SizedBox(height: 16),
                      ElevatedButton.icon(
                        onPressed: _showCreatePlanDialog,
                        icon: const Icon(Icons.add),
                        label: const Text('Create Your First Plan'),
                      ),
                    ],
                  ),
                )
              : MaxWidthBox(
                  child: ListView.builder(
                    padding: const EdgeInsets.fromLTRB(16, 16, 16, 80),
                    itemCount: _plans.length,
                    itemBuilder: (context, index) {
                    final plan = _plans[index];
                    return Card(
                      margin: const EdgeInsets.only(bottom: 16),
                      elevation: 2,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(16),
                        onTap: () {
                          AnalyticsService.instance.trackFeatureAction(
                            'watch_plans',
                            'watch_plan_start',
                            metadata: {'planId': plan.id},
                          );
                          context.push('/watch-plans/${plan.id}', extra: plan);
                        },
                        child: Padding(
                          padding: const EdgeInsets.all(16),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                children: [
                                  Expanded(
                                    child: Text(
                                      plan.title,
                                      style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
                                    ),
                                  ),
                                  Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                    decoration: BoxDecoration(
                                      color: context.tokens.accent.withValues(alpha: 0.12),
                                      borderRadius: BorderRadius.circular(12),
                                    ),
                                    child: Row(
                                      children: [
                                        Icon(Icons.local_fire_department, size: 16, color: context.tokens.accent),
                                        const SizedBox(width: 4),
                                        Text(
                                          '${plan.streakDays}d streak',
                                          style: TextStyle(fontSize: 13, fontWeight: FontWeight.bold, color: context.tokens.accent),
                                        ),
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 8),
                              if (plan.description != null)
                                Text(
                                  plan.description!,
                                  style: TextStyle(color: context.tokens.onSurfaceMuted, fontSize: 13),
                                ),
                              const SizedBox(height: 14),
                              Wrap(
                                spacing: 12,
                                runSpacing: 8,
                                alignment: WrapAlignment.spaceBetween,
                                crossAxisAlignment: WrapCrossAlignment.center,
                                children: [
                                  Row(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      Icon(Icons.timer_outlined, size: 16, color: theme.colorScheme.primary),
                                      const SizedBox(width: 6),
                                      Flexible(
                                        child: Text('${plan.targetMinutesPerDay} mins/day', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w500)),
                                      ),
                                    ],
                                  ),
                                  Row(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      Icon(Icons.check_circle_outline, size: 16, color: Theme.of(context).colorScheme.primary),
                                      const SizedBox(width: 6),
                                      Flexible(
                                        child: Text('${plan.completedVideosCount} completed', style: const TextStyle(fontSize: 13)),
                                      ),
                                    ],
                                  ),
                                  TextButton(
                                    onPressed: () {
                                      context.push('/watch-plans/${plan.id}', extra: plan);
                                    },
                                    child: const Text('Continue Plan →'),
                                  ),
                                ],
                              ),
                            ],
                          ),
                        ),
                      ),
                    );
                  },
                ),
              ),
    );
  }
}

class _CreateWatchPlanDialog extends StatefulWidget {
  const _CreateWatchPlanDialog();

  @override
  State<_CreateWatchPlanDialog> createState() => _CreateWatchPlanDialogState();
}

class _CreateWatchPlanDialogState extends State<_CreateWatchPlanDialog> {
  final TextEditingController _titleCtrl = TextEditingController();
  final TextEditingController _descCtrl = TextEditingController();
  int _targetMins = 20;

  @override
  void dispose() {
    _titleCtrl.dispose();
    _descCtrl.dispose();
    super.dispose();
  }

  void _submit() {
    final title = _titleCtrl.text.trim();
    if (title.isEmpty) return;
    final desc = _descCtrl.text.trim();
    final newPlan = WatchPlan(
      id: 'plan_${DateTime.now().millisecondsSinceEpoch}',
      title: title,
      description: desc.isNotEmpty ? desc : null,
      targetMinutesPerDay: _targetMins,
      completedVideosCount: 0,
      streakDays: 0,
      createdAt: DateTime.now(),
    );
    Navigator.pop(context, newPlan);
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      insetPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 24),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      title: Row(
        children: [
          Icon(
            Icons.playlist_add,
            color: Theme.of(context).colorScheme.primary,
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Text('Create ${AppConfig.appName} Plan'),
          ),
        ],
      ),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            TextField(
              controller: _titleCtrl,
              decoration: const InputDecoration(
                labelText: 'Plan Title *',
                hintText: 'e.g. Daily Calculus Sprint',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _descCtrl,
              maxLines: 2,
              decoration: const InputDecoration(
                labelText: 'Description (Optional)',
                hintText: 'What are your learning goals?',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 16),
            Text(
              'Daily Goal: $_targetMins minutes/day',
              style: const TextStyle(fontWeight: FontWeight.bold),
            ),
            Slider(
              value: _targetMins.toDouble(),
              min: 5,
              max: 60,
              divisions: 11,
              label: '$_targetMins mins',
              onChanged: (val) {
                setState(() => _targetMins = val.toInt());
              },
            ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Cancel'),
        ),
        ElevatedButton(
          onPressed: _submit,
          child: const Text('Create Plan'),
        ),
      ],
    );
  }
}
