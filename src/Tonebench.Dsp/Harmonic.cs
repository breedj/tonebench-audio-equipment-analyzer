namespace Tonebench.Dsp;

/// <summary>One located harmonic: order 1 is the fundamental itself (Dbc == 0 by definition).</summary>
/// <param name="NoiseDbc">
/// The noise the analyzer subtracted from this harmonic's skirt, as a power over the same skirt
/// relative to the fundamental -- i.e. what this harmonic would read if it were nothing but noise.
/// A harmonic whose <see cref="Dbc"/> is at or below it is not measurably above the local floor,
/// which is what the Harmonics tab greys a row for. NaN for the fundamental and wherever no floor
/// was subtracted.
/// </param>
public readonly record struct Harmonic(
    int Order, int Bin, double AmplitudeVrms, double AmplitudeDbv, double Dbc, double NoiseDbc = double.NaN);

/// <summary>
/// One tone as <see cref="HarmonicAnalyzer.MeasureTone"/> found it: the bin the peak actually sits
/// on, its noise-subtracted amplitude, and the local noise density that was subtracted (0 when the
/// caller asked for no subtraction).
/// </summary>
public readonly record struct ToneMeasurement(int Bin, double AmplitudeVrms, double NoiseDensityV2PerHz);
