package com.olonsocietyacademy.lockdown;
import android.accessibilityservice.AccessibilityService;
import android.view.accessibility.AccessibilityEvent;
import android.widget.Toast;
public class LockService extends AccessibilityService {
 @Override public void onAccessibilityEvent(AccessibilityEvent e){
  if(e==null||e.getEventType()!=AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED||!LockState.target(e.getPackageName())||LockState.remaining(this)<=0)return;
  if(performGlobalAction(GLOBAL_ACTION_HOME))Toast.makeText(this,"OLFX LOCKDOWN: MetaTrader restringido",Toast.LENGTH_SHORT).show();
 }
 @Override public void onInterrupt(){}
}