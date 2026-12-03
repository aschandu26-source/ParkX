
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC

URL = "https://cwj6zp5j-3000.inc1.devtunnels.ms/"

driver = webdriver.Chrome()

try:
    driver.maximize_window()

    # Open PARKX
    driver.get(URL)

    wait = WebDriverWait(driver, 20)

    # Wait for webpage to load
    wait.until(
        EC.presence_of_element_located((By.TAG_NAME, "body"))
    )

    print("Website URL:", driver.current_url)
    print("Website title:", driver.title)

    # Inspect actual page elements
    print("\nBUTTONS:")
    for button in driver.find_elements(By.TAG_NAME, "button"):
        print(button.text, button.get_attribute("id"))

    print("\nINPUT FIELDS:")
    for field in driver.find_elements(By.TAG_NAME, "input"):
        print(
            field.get_attribute("name"),
            field.get_attribute("id"),
            field.get_attribute("type")
        )

    print("\nPAGE TEXT:")
    print(driver.find_element(By.TAG_NAME, "body").text)

    # Save screenshot
    driver.save_screenshot("parkx_inspection.png")

finally:
    driver.quit()
