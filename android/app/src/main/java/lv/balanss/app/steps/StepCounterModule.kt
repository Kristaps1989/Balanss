package lv.balanss.app.steps

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Handler
import android.os.Looper
import android.os.SystemClock

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/**
 * The phone's own step counter (Sensor.TYPE_STEP_COUNTER), for people without a watch.
 *
 * The sensor counts in hardware all the time, also while the app is closed, and reports the
 * total number of steps since the phone was switched on. The app reads that total whenever it
 * is opened and works out the difference itself (src/lib/health/phoneStepsLogic.ts), so there
 * is no background service and nothing runs while the app is closed.
 *
 * Needs the ACTIVITY_RECOGNITION runtime permission (Android 10+), which the JS side asks for.
 */
class StepCounterModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {

  override fun getName(): String = NAME

  private fun manager(): SensorManager? = context.getSystemService(Context.SENSOR_SERVICE) as? SensorManager

  /** True when the phone has a hardware step counter. */
  @ReactMethod
  fun isAvailable(promise: Promise) {
    promise.resolve(manager()?.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) != null)
  }

  /**
   * One reading: `{ steps, bootMs }` — steps since the phone was switched on, and when that was
   * (epoch ms; a different value means the phone restarted and the count began again from 0).
   * Resolves null when there is no sensor, no permission, or no value within a few seconds.
   */
  @ReactMethod
  fun read(promise: Promise) {
    val manager = manager()
    val sensor = manager?.getDefaultSensor(Sensor.TYPE_STEP_COUNTER)
    if (manager == null || sensor == null) {
      promise.resolve(null)
      return
    }
    val handler = Handler(Looper.getMainLooper())
    var done = false
    val listener = object : SensorEventListener {
      override fun onSensorChanged(event: SensorEvent) {
        if (done) return
        done = true
        manager.unregisterListener(this)
        handler.removeCallbacksAndMessages(null)
        val map = Arguments.createMap()
        map.putDouble("steps", event.values[0].toDouble())
        map.putDouble("bootMs", (System.currentTimeMillis() - SystemClock.elapsedRealtime()).toDouble())
        promise.resolve(map)
      }

      override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit
    }
    val registered = try {
      manager.registerListener(listener, sensor, SensorManager.SENSOR_DELAY_FASTEST, handler)
    } catch (e: Exception) {
      false
    }
    if (!registered) {
      promise.resolve(null)
      return
    }
    handler.postDelayed({
      if (!done) {
        done = true
        manager.unregisterListener(listener)
        promise.resolve(null)
      }
    }, TIMEOUT_MS)
  }

  companion object {
    const val NAME = "ZestSteps"
    private const val TIMEOUT_MS = 4000L
  }
}
