import 'dart:math' as math;
import 'package:flutter/material.dart';
import '../theme/brand_theme.dart';

class SalesChart extends StatefulWidget {
  final List<Map<String, dynamic>> series;
  final double height;

  const SalesChart({
    super.key,
    required this.series,
    this.height = 175,
  });

  @override
  State<SalesChart> createState() => _SalesChartState();
}

class _SalesChartState extends State<SalesChart> {
  int? selectedIndex;

  @override
  void didUpdateWidget(covariant SalesChart oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.series.isNotEmpty) {
      selectedIndex = widget.series.length - 1;
    } else {
      selectedIndex = null;
    }
  }

  @override
  void initState() {
    super.initState();
    if (widget.series.isNotEmpty) {
      selectedIndex = widget.series.length - 1;
    }
  }

  @override
  Widget build(BuildContext context) {
    if (widget.series.isEmpty) {
      return SizedBox(
        height: widget.height,
        child: const Center(
          child: Text('No sales history for this period yet.',
              style: TextStyle(color: BrandTheme.textSecondary, fontSize: 13)),
        ),
      );
    }

    final values = widget.series
        .map((e) => (e['totalSales'] as num?)?.toDouble() ?? 0.0)
        .toList();
    final maxVal = math.max(values.reduce(math.max), 100.0);
    final activeIdx = (selectedIndex != null && selectedIndex! < widget.series.length)
        ? selectedIndex!
        : widget.series.length - 1;
    final activePoint = widget.series[activeIdx];
    final activeAmount = (activePoint['totalSales'] as num?)?.toDouble() ?? 0.0;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Align(
          alignment: Alignment.centerRight,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
            decoration: BoxDecoration(
              color: BrandTheme.bgElevated,
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: BrandTheme.borderStrong),
            ),
            child: Text(
              '${activePoint['label'] ?? ''}: ${BrandTheme.formatInr(activeAmount)}',
              style: const TextStyle(
                color: BrandTheme.textPrimary,
                fontSize: 11.5,
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
        ),
        const SizedBox(height: 6),
        SizedBox(
          height: widget.height,
          child: LayoutBuilder(
            builder: (context, constraints) => GestureDetector(
              onTapDown: (d) => _selectAt(d.localPosition.dx, constraints.maxWidth),
              onHorizontalDragUpdate: (d) =>
                  _selectAt(d.localPosition.dx, constraints.maxWidth),
              child: CustomPaint(
                size: Size(constraints.maxWidth, widget.height),
                painter: _SalesAreaPainter(
                  series: widget.series,
                  maxVal: maxVal,
                  selectedIndex: activeIdx,
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }

  void _selectAt(double dx, double width) {
    if (widget.series.length < 2) return;
    const leftPad = 38.0;
    const rightPad = 12.0;
    final plotW = math.max(1.0, width - leftPad - rightPad);
    final ratio = ((dx - leftPad) / plotW).clamp(0.0, 1.0);
    final idx = (ratio * (widget.series.length - 1)).round();
    if (idx != selectedIndex) {
      setState(() => selectedIndex = idx);
    }
  }
}

class _SalesAreaPainter extends CustomPainter {
  final List<Map<String, dynamic>> series;
  final double maxVal;
  final int selectedIndex;

  _SalesAreaPainter({
    required this.series,
    required this.maxVal,
    required this.selectedIndex,
  });

  @override
  void paint(Canvas canvas, Size size) {
    const leftPad = 38.0;
    const rightPad = 12.0;
    const topPad = 12.0;
    const bottomPad = 24.0;
    final plotW = math.max(10.0, size.width - leftPad - rightPad);
    final plotH = math.max(10.0, size.height - topPad - bottomPad);

    final gridPaint = Paint()
      ..color = BrandTheme.border.withValues(alpha: 0.45)
      ..strokeWidth = 0.8;

    // Horizontal Y-axis gridlines & labels (0, mid, max)
    final ticks = [0.0, maxVal * 0.5, maxVal];
    for (var i = 0; i < ticks.length; i++) {
      final frac = i / 2.0;
      final y = topPad + plotH * (1 - frac);
      canvas.drawLine(Offset(leftPad, y), Offset(leftPad + plotW, y), gridPaint);
      final label = ticks[i] == 0 ? '0' : BrandTheme.formatInr(ticks[i], compact: true).replaceAll('₹', '');
      final tp = TextPainter(
        text: TextSpan(
          text: label,
          style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 10),
        ),
        textDirection: TextDirection.ltr,
      )..layout();
      tp.paint(canvas, Offset(0, y - tp.height / 2));
    }

    final points = <Offset>[];
    final count = series.length;
    for (var i = 0; i < count; i++) {
      final val = (series[i]['totalSales'] as num?)?.toDouble() ?? 0.0;
      final x = count == 1 ? leftPad + plotW / 2 : leftPad + (i / (count - 1)) * plotW;
      final y = topPad + plotH * (1 - (val / maxVal).clamp(0.0, 1.0));
      points.add(Offset(x, y));
    }

    if (points.isEmpty) return;

    // Build smooth cubic path
    final linePath = Path()..moveTo(points.first.dx, points.first.dy);
    for (var i = 0; i < points.length - 1; i++) {
      final p0 = points[i];
      final p1 = points[i + 1];
      final ctrlX = (p0.dx + p1.dx) / 2;
      linePath.cubicTo(ctrlX, p0.dy, ctrlX, p1.dy, p1.dx, p1.dy);
    }

    final fillPath = Path.from(linePath)
      ..lineTo(points.last.dx, topPad + plotH)
      ..lineTo(points.first.dx, topPad + plotH)
      ..close();

    final fillPaint = Paint()
      ..shader = LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        colors: [
          BrandTheme.gold.withValues(alpha: 0.36),
          BrandTheme.gold.withValues(alpha: 0.02),
        ],
      ).createShader(Rect.fromLTWH(leftPad, topPad, plotW, plotH));

    canvas.drawPath(fillPath, fillPaint);

    final strokePaint = Paint()
      ..color = BrandTheme.gold
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.4
      ..strokeCap = StrokeCap.round;
    canvas.drawPath(linePath, strokePaint);

    // Highlight active dot + vertical guide line
    final sel = points[selectedIndex.clamp(0, points.length - 1)];
    final guidePaint = Paint()
      ..color = BrandTheme.gold.withValues(alpha: 0.35)
      ..strokeWidth = 1;
    canvas.drawLine(Offset(sel.dx, topPad), Offset(sel.dx, topPad + plotH), guidePaint);
    canvas.drawCircle(sel, 7, Paint()..color = BrandTheme.gold.withValues(alpha: 0.28));
    canvas.drawCircle(sel, 4.2, Paint()..color = Colors.white);
    canvas.drawCircle(
      sel,
      4.2,
      Paint()
        ..color = BrandTheme.gold
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.6,
    );

    // Bottom date labels (max 5 evenly spaced)
    final labelStep = math.max(1, (count / 4).ceil());
    for (var i = 0; i < count; i += labelStep) {
      final lbl = (series[i]['label'] ?? '').toString();
      if (lbl.isEmpty) continue;
      final tp = TextPainter(
        text: TextSpan(
          text: lbl,
          style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 10),
        ),
        textDirection: TextDirection.ltr,
      )..layout();
      final x = (points[i].dx - tp.width / 2).clamp(leftPad, size.width - tp.width);
      tp.paint(canvas, Offset(x, topPad + plotH + 6));
    }
  }

  @override
  bool shouldRepaint(covariant _SalesAreaPainter oldDelegate) =>
      oldDelegate.series != series ||
      oldDelegate.selectedIndex != selectedIndex ||
      oldDelegate.maxVal != maxVal;
}

/// Subtle miniature sparkline drawn at bottom of KPI metric cards.
class MiniSparkPainter extends CustomPainter {
  final double seed;
  const MiniSparkPainter({this.seed = 0.4});

  @override
  void paint(Canvas canvas, Size size) {
    final path = Path()
      ..moveTo(0, size.height * (0.85 - seed * 0.2))
      ..cubicTo(
        size.width * 0.3,
        size.height * 0.35,
        size.width * 0.65,
        size.height * 0.9,
        size.width,
        size.height * 0.2,
      );
    final fill = Path.from(path)
      ..lineTo(size.width, size.height)
      ..lineTo(0, size.height)
      ..close();

    canvas.drawPath(
      fill,
      Paint()
        ..shader = LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [
            BrandTheme.gold.withValues(alpha: 0.20),
            BrandTheme.gold.withValues(alpha: 0.0),
          ],
        ).createShader(Rect.fromLTWH(0, 0, size.width, size.height)),
    );
    canvas.drawPath(
      path,
      Paint()
        ..color = BrandTheme.gold.withValues(alpha: 0.55)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.4,
    );
  }

  @override
  bool shouldRepaint(covariant MiniSparkPainter oldDelegate) => false;
}
