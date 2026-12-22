from nasa_api import get_nasa_data

# Sample Shivamogga coordinates
latitude = 13.9299
longitude = 75.5681

# Get environmental data from NASA
weather = get_nasa_data(latitude, longitude)

# Display results
if weather:
    params = weather["parameters"]
    print("\nNASA POWER DATA RECEIVED SUCCESSFULLY!")
    print(f"Window: {weather['period_start']} to {weather['period_end']}")

    print("\nTemperature:")
    print(params["T2M"])

    print("\nHumidity:")
    print(params["RH2M"])

    print("\nRainfall:")
    print(params["PRECTOTCORR"])

    print("\nSolar Radiation:")
    print(params["ALLSKY_SFC_SW_DWN"])

    print("\nWind Speed:")
    print(params["WS2M"])
else:
    print("Unable to retrieve NASA data.")
